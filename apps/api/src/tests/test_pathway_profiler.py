"""The pathway profiler (C-8, DEV-316; PN-79, PN-81): Care, Create, Build or Explore, from 20 rated cards."""

import asyncio

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.learning import LearningResponseAttempt
from src.db.portfolio import Portfolio, ProfileTrait
from src.db.portfolio_records import PortfolioResult
from src.db.users import User, UserReadPublic
from src.services import pathway_profiler as profiler, portfolio_results
from src.services.coach import learner as coach_learner
from src.services.learning import assessments
from src.services.learning import run_navigation
from src.tests.test_builtin_activities import _issue, _pages, _plan, _progress, _result, _run_row, _session, _start, _submit
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _user


def _ratings(**by_pathway: int) -> dict[str, int]:
    """Every card in a pathway rated the same; unnamed pathways get 1 (Not for me)."""
    return {card["key"]: by_pathway.get(card["pathway"], 1) for card in profiler.CARDS}


BUILDER = {"ratings": _ratings(build=5, create=2), "strengths": ["hands", "numbers"], "causes": ["7", "13"]}
WORRIED = {"picked": ["money", "direction"], "other": "My family wants me to stay close"}


def test_c8_cards_are_shuffled_per_learner_never_two_from_the_same_pathway_in_a_row():
    orders = set()
    for seed in range(40):
        cards = profiler.deck(f"user_{seed}")
        assert sorted(card["key"] for card in cards) == sorted(card["key"] for card in profiler.CARDS)
        assert all(a["pathway"] != b["pathway"] for a, b in zip(cards, cards[1:]))
        assert [card["key"] for card in profiler.deck(f"user_{seed}")] == [card["key"] for card in cards]  # the same learner keeps their order
        orders.add(tuple(card["key"] for card in cards))
    assert len(orders) > 30


def test_c8_each_pathway_sums_its_five_cards_from_5_to_25_and_the_highest_is_the_pathway():
    totals = profiler.scores(_ratings(build=5, create=2))
    assert totals == {"care": 5, "create": 10, "build": 25, "explore": 5}
    assert profiler.outcome(totals, None) == {"pathway": "build", "also": None, "summary": "Build"}
    for bad in ({}, {**_ratings(), "community": 6}, {**_ratings(), "community": 0}, {**_ratings(), "community": True}, {**_ratings(), "extra": 3}):
        with pytest.raises(HTTPException):
            profiler.scores(bad)


def test_c8_top_two_within_2_points_ask_a_better_saturday_and_skipping_it_names_both():
    ratings = {**_ratings(build=4, create=4), "art_music": 3}  # build 20, create 19
    totals = profiler.scores(ratings)
    assert profiler.needs_tiebreak(totals)
    assert profiler.outcome(totals, None)["summary"] == "Build, with a lot of Create"
    assert profiler.outcome(totals, "create") == {"pathway": "create", "also": None, "summary": "Create"}
    # A tie-breaker only picks between the two closest, and only when they're close.
    with pytest.raises(HTTPException):
        profiler.check({"ratings": ratings, "tiebreak": "care", "causes": ["1"]})
    with pytest.raises(HTTPException):
        profiler.check({"ratings": _ratings(build=5), "tiebreak": "build", "causes": ["1"]})


def test_c8_no_pathway_above_12_is_still_exploring():
    totals = profiler.scores(_ratings(build=2, create=2, care=2, explore=2))
    assert max(totals.values()) == 10
    assert profiler.outcome(totals, None) == {"pathway": None, "also": None, "summary": "Still exploring"}
    assert not profiler.needs_tiebreak(totals)


def test_c8_strengths_and_global_goals_are_checked_and_become_strengths_and_causes():
    for bad in ({**BUILDER, "strengths": ["hands", "numbers", "words", "music"]}, {**BUILDER, "strengths": ["unsure", "hands"]}, {**BUILDER, "causes": []},
                {**BUILDER, "causes": ["1", "2", "3", "4"]}, {**BUILDER, "causes": ["17"]}, {**BUILDER, "mood": "fine"}):
        with pytest.raises(HTTPException):
            profiler.check(bad)
    with _session() as db:
        taken = profiler.take(BUILDER, _user(LEARNER), db)
        assert taken["summary"] == "Build" and taken["result"]["kind"] == "pathway"
        data = taken["result"]["data"]
        assert data["template"] == "pathway" and data["scores"]["build"] == 25 and data["causes"] == ["Affordable and clean energy", "Climate action"]
        assert data["top_cards"][0] in {card["title"] for card in profiler.CARDS if card["pathway"] == "build"}
        portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == LEARNER)).one()
        labels = [row.label for row in db.exec(select(ProfileTrait).where(ProfileTrait.portfolio_id == portfolio.id, ProfileTrait.trait_type == "strength")).all()]
        assert labels == ["Moving and using my hands", "Numbers and logic"]


def test_pn79_taking_it_again_updates_the_one_pathway_result():
    with _session() as db:
        first = profiler.take(BUILDER, _user(LEARNER), db)["result"]
        assert profiler.latest(_user(LEARNER), db)["taken"]["result_uuid"] == first["result_uuid"]
        again = profiler.take({**BUILDER, "ratings": _ratings(care=5)}, _user(LEARNER), db)["result"]
        assert again["result_uuid"] == first["result_uuid"] and again["summary"] == "Care"
        assert len(db.exec(select(PortfolioResult).where(PortfolioResult.source == "pathway_profiler")).all()) == 1


def test_c8_taking_it_in_a_plan_writes_the_same_result_and_completes_the_step():
    with _session() as db:
        goal = _issue(db, _plan(db, "pathway_profiler", "Find your pathway"))
        run = _start(db, goal, "Find your pathway")
        _submit(db, run, BUILDER)
        assert _result(db) is not None
        result = db.exec(select(PortfolioResult).where(PortfolioResult.source == "pathway_profiler")).one()
        assert (result.source, result.kind, result.summary) == ("pathway_profiler", "pathway", "Build")
        assert _progress(db, goal, "Find your pathway") == "completed"


def test_pn81_what_is_hard_about_planning_never_reaches_staff_or_the_portfolio():
    with _session() as db:
        learner = _user(LEARNER)
        profiler.take(BUILDER, learner, db)
        assert profiler.save_worries(WORRIED, learner, db)["labels"] == ["Money and debt", "No clear direction"]
        row = db.get(User, LEARNER)

        # Staff reading the learner see no worries: the user as others get it, the portfolio, the result.
        assert profiler.WORRIES_KEY not in (UserReadPublic.model_validate(row).details or {})
        portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == LEARNER)).one()
        for shown in (portfolio_results.results_for_shell(portfolio, db), portfolio_results.results_for_shell(portfolio, db, public_only=True)):
            assert "money" not in str(shown).lower() and "family" not in str(shown).lower()
        # Staff asking for "their" worries get their own (none), never the learner's.
        for person in (ADMIN, OTHER):
            assert profiler.worries_of(db.get(User, person)) == {"picked": [], "labels": [], "other": ""}

        # The learner and Coach read them.
        assert profiler.worries_of(row)["other"] == "My family wants me to stay close"
        assert "Money and debt" in coach_learner.who(db, LEARNER)["hard_about_planning"]
        assert "hard_about_planning" not in coach_learner.who(db, OTHER)


def test_pn81_worries_answered_in_the_activity_are_kept_privately_and_never_on_the_run_staff_review():
    with _session() as db:
        goal = _issue(db, _plan(db, "pathway_profiler", "Find your pathway"))
        run = _start(db, goal, "Find your pathway")
        _submit(db, run, {**BUILDER, "worries": WORRIED})
        assert _progress(db, goal, "Find your pathway") == "completed"
        for attempt in db.exec(select(LearningResponseAttempt)).all():
            for said in (str(attempt.answer).lower(), str(attempt.result).lower()):
                assert "money" not in said and "family" not in said and "direction" not in said
        db.expire_all()
        assert profiler.worries_of(db.get(User, LEARNER))["other"] == "My family wants me to stay close"
        assert "worries" not in str(_pathway(db).data)
        with pytest.raises(HTTPException):
            assessments.assessment("pathway_profiler").check({**BUILDER, "worries": WORRIED})


def _pathway(db) -> PortfolioResult:
    db.expire_all()
    return db.exec(select(PortfolioResult).where(PortfolioResult.kind == "pathway")).one()


def _close_call() -> dict:
    """Build 25, Create 24: close enough to ask the tie-breaker."""
    ratings = _ratings(build=5, create=5)
    ratings[next(card["key"] for card in profiler.CARDS if card["pathway"] == "create")] = 4
    return {**BUILDER, "ratings": ratings}


def test_c8_the_better_saturday_page_comes_only_for_a_close_call_and_names_the_two_close_pathways():
    with _session() as db:
        goal = _issue(db, _plan(db, "pathway_profiler", "Find your pathway"))
        run = _start(db, goal, "Find your pathway")
        _submit(db, run, BUILDER, stop_before="What are you naturally")
        route = run_navigation._run_navigation(db, _run_row(db, run))["path"]
        titles = [page.title for page in _pages(db, run) if page.page_uuid in route]
        assert "Which sounds like a better Saturday?" not in titles

        other = _issue(db, _plan(db, "pathway_profiler", "Pathway two"))
        close = _start(db, other, "Pathway two")
        _submit(db, close, {**_close_call(), "tiebreak": "create"}, stop_before="What are you naturally")
        route = run_navigation._run_navigation(db, _run_row(db, close))["path"]
        ties = [page for page in _pages(db, close) if page.page_uuid in route and page.title.startswith("Which sounds")]
        assert len(ties) == 1 and "Create and Build came out close" in str(ties[0].content)
        _submit(db, close, {**_close_call(), "tiebreak": "create"})
        assert _pathway(db).summary == "Create"


def test_c8_skipping_the_better_saturday_names_both():
    with _session() as db:
        goal = _issue(db, _plan(db, "pathway_profiler", "Find your pathway"))
        _submit(db, _start(db, goal, "Find your pathway"), _close_call())
        assert _pathway(db).summary == "Build, with a lot of Create"


def test_pn81_a_profile_save_cannot_overwrite_or_read_out_the_worries():
    with _session() as db:
        profiler.save_worries(WORRIED, _user(LEARNER), db)
        row = db.get(User, LEARNER)
        from src.db.users import UserUpdate
        from src.services.users.users import update_user
        from src.tests.plan_world import _request

        payload = UserUpdate(username=row.username, first_name="U", last_name="2", email=row.email, details={profiler.WORRIES_KEY: {"picked": []}})
        try:
            asyncio.run(update_user(_request(), db, LEARNER, _user(LEARNER), payload))
        except HTTPException:
            pass  # a refused save leaves them too
        db.expire_all()
        assert profiler.worries_of(db.get(User, LEARNER))["picked"] == ["money", "direction"]


def test_c8_the_tie_breaker_adds_a_point_to_the_pathway_it_picks():
    ratings = {**_ratings(build=4, create=4), "art_music": 3}  # build 20, create 19
    payload, found, _ = profiler.result_write({"ratings": ratings, "tiebreak": "create", "causes": ["1"]})
    assert payload.data["scores"]["create"] == 20 and payload.data["scores"]["build"] == 20 and found["pathway"] == "create"
    # Skipped, or not close enough to ask: the scores are the cards' own.
    skipped, _, _ = profiler.result_write({"ratings": ratings, "causes": ["1"]})
    assert skipped.data["scores"] == profiler.scores(ratings)
