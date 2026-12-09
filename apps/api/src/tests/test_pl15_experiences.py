"""PL-15 (DEV-350): one experience model shared by the phases and the portfolio, named after the rule each test proves.

R1 one model, stored once; R2 shown in every phase its dates overlap; R3 phases and the portfolio read and change
the same records; R4 moving over loses nothing; R5 a job's pay reaches each phase it covers; R6 what others see.
Safety: only the learner, and people they share their plans with, read their experiences; only the learner changes them.
"""

import pytest
from fastapi import HTTPException
from sqlmodel import SQLModel, select

from src.db.life_plans import LifePlan, PhaseThreshold
from src.db.portfolio import Portfolio, TimelineEntry, TimelineEntryBlock, TimelineEntryCreate, TimelineEntryUpdate, TimelineProjectLink
from src.services import experiences
from src.services import portfolio as portfolio_service
from src.services.life_plans import plans
from src.tests.test_goals import LEARNER, OTHER, _user
from src.tests.test_threshold_rules import _session as _threshold_session, _share_phases

COLLEGE = {"id": "col", "title": "College", "starts": "2027-09", "months": 24}
WORK = {"id": "work", "title": "First job", "starts": "2029-09", "months": 24, "after": ["col"]}
JOB = {"kind": "working", "career": "29-2056.00", "career_title": "Vet tech", "employer": "Eugene Animal Clinic"}


def _session():
    db = _threshold_session()
    SQLModel.metadata.create_all(db.get_bind(), tables=[Portfolio.__table__, TimelineEntry.__table__, TimelineEntryBlock.__table__, TimelineProjectLink.__table__])  # type: ignore[attr-defined]
    for model in (LifePlan, PhaseThreshold, TimelineEntry, Portfolio):  # start with no plan and no experiences
        db.exec(model.__table__.delete())  # type: ignore[attr-defined]
    db.commit()
    return db


def _save(db, phases: list[dict], user_id: int = LEARNER) -> dict:
    current = plans.get_plan(db, _user(user_id))
    body = plans.SavePlan(document=plans.LifePlanDocument.model_validate({"version": 1, "start": "2027-09", "lengths": True, "phases": phases}),
                          revision=current["revision"] if current else None)
    return plans.save_plan(db, _user(user_id), body)["document"]


def _phase(document: dict, phase_id: str) -> dict:
    return next(phase for phase in document["phases"] if phase["id"] == phase_id)


def _timeline(db, user_id: int = LEARNER, public_only: bool = False) -> list[TimelineEntry]:
    portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == user_id)).first()
    return list(db.exec(portfolio_service._timeline_query(portfolio.id, public_only=public_only)).all()) if portfolio else []


def _portfolio_job(db, start: str, end: str | None = None, current: bool = False, title: str = "Kennel helper") -> dict:
    return portfolio_service.create_timeline(TimelineEntryCreate(title=title, entry_type="employment", organization="Paws", start_date=start, end_date=end, is_current=current),
                                             _user(LEARNER), db)


def test_r1_one_model_covers_school_work_and_anything_else_each_stored_once():
    with _session() as db:
        document = _save(db, [{**COLLEGE, "activities": [{"kind": "learning", "level": "uni", "school": "Lane CC"}, JOB, {"kind": "other", "title": "Volunteering at the shelter"}]}])
        kinds = [(a["kind"], a.get("school") or a.get("career_title") or a.get("title")) for a in _phase(document, "col")["activities"]]
        assert sorted(kinds) == [("learning", "Lane CC"), ("other", "Volunteering at the shelter"), ("working", "Vet tech")]
        assert sorted(e.entry_type for e in _timeline(db)) == ["education", "employment", "other"]
        # Saving again with what came back stores nothing twice.
        _save(db, [{**COLLEGE, "activities": _phase(document, "col")["activities"]}])
        assert len(_timeline(db)) == 3


def test_r2_an_experience_shows_in_every_phase_its_dates_overlap_part_of_one_or_several():
    with _session() as db:
        _save(db, [COLLEGE, WORK, {"id": "later", "title": "Later", "starts": "2031-09", "months": 12, "after": ["work"]}])
        _portfolio_job(db, "2028-06", "2030-02")  # the end of college into the first job
        _portfolio_job(db, "2031-10", current=True, title="Clinic manager")  # ongoing, from part way into Later
        document = plans.get_plan(db, _user(LEARNER))["document"]
        titles = {pid: [a.get("career_title") for a in _phase(document, pid)["activities"]] for pid in ("col", "work", "later")}
        assert titles == {"col": ["Kennel helper"], "work": ["Kennel helper"], "later": ["Clinic manager"]}


def test_r2_one_made_in_a_phase_takes_the_phase_dates_and_follows_the_phase_when_it_moves():
    with _session() as db:
        _save(db, [{**COLLEGE, "activities": [JOB]}])
        entry = _timeline(db)[0]
        assert (entry.start_date, entry.end_date) == ("2027-09", "2029-08")
        _save(db, [{**COLLEGE, "starts": "2028-01", "activities": plans.get_plan(db, _user(LEARNER))["document"]["phases"][0]["activities"]}])
        db.refresh(entry)
        assert (entry.start_date, entry.end_date) == ("2028-01", "2029-12")


def test_r3_adding_editing_and_removing_in_a_phase_is_the_same_change_on_the_portfolio():
    with _session() as db:
        document = _save(db, [{**COLLEGE, "activities": [JOB]}])
        [entry] = _timeline(db)
        assert (entry.title, entry.organization) == ("Vet tech", "Eugene Animal Clinic")
        edited = [{**_phase(document, "col")["activities"][0], "employer": "Lane Vet"}]
        _save(db, [{**COLLEGE, "activities": edited}])
        db.refresh(entry)
        assert entry.organization == "Lane Vet" and len(_timeline(db)) == 1
        _save(db, [{**COLLEGE, "activities": []}])
        assert _timeline(db) == []
        # The plan itself never keeps a copy.
        stored = db.exec(select(LifePlan).where(LifePlan.user_id == LEARNER)).one().document
        assert all("activities" not in phase for phase in stored["phases"])


def test_r3_adding_editing_and_removing_on_the_portfolio_is_the_same_change_in_the_phases():
    with _session() as db:
        _save(db, [COLLEGE])
        made = _portfolio_job(db, "2028-01", "2028-08")
        assert [a["career_title"] for a in _phase(plans.get_plan(db, _user(LEARNER))["document"], "col")["activities"]] == ["Kennel helper"]
        portfolio_service.update_timeline(made["timeline_uuid"], TimelineEntryUpdate(title="Kennel lead", revision=made["revision"]), _user(LEARNER), db)
        assert [a["career_title"] for a in _phase(plans.get_plan(db, _user(LEARNER))["document"], "col")["activities"]] == ["Kennel lead"]
        portfolio_service.archive_timeline(made["timeline_uuid"], made["revision"] + 1, _user(LEARNER), db)
        assert _phase(plans.get_plan(db, _user(LEARNER))["document"], "col")["activities"] == []


def test_r3_a_plan_page_open_before_a_portfolio_change_cant_save_over_it():
    with _session() as db:
        _save(db, [COLLEGE])
        stale = plans.get_plan(db, _user(LEARNER))
        _portfolio_job(db, "2028-01", "2028-08")
        body = plans.SavePlan(document=plans.LifePlanDocument.model_validate(stale["document"]), revision=stale["revision"])
        with pytest.raises(HTTPException) as refused:
            plans.save_plan(db, _user(LEARNER), body)
        assert refused.value.status_code == 409 and len(_timeline(db)) == 1


def test_r4_moving_over_keeps_every_phase_and_timeline_experience_and_both_copies_of_the_same_one():
    with _session() as db:
        portfolio_service.get_or_create_portfolio(_user(LEARNER), db)
        _portfolio_job(db, "2028-01", "2028-08", title="Vet tech")  # the same job the phase describes
        db.add(LifePlan(plan_uuid="lp_old", user_id=LEARNER, revision=1, creation_date="", update_date="",
                        document={"version": 1, "start": "2027-09", "phases": [{**COLLEGE, "activities": [JOB, {"kind": "learning", "level": "uni"}]}, {**WORK, "activities": []}]}))
        db.commit()
        assert experiences.move_phase_activities(db, dry_run=True) == {"plans": 1, "phase_experiences_moved": 2, "timeline_experiences_now_in_phases": 1, "learners": 1}
        assert len(_timeline(db)) == 1
        experiences.move_phase_activities(db)
        db.commit()
        moved = [e for e in _timeline(db) if e.source == "phase"]
        assert sorted((e.entry_type, e.start_date, e.end_date) for e in moved) == [("education", "2027-09", "2029-08"), ("employment", "2027-09", "2029-08")]
        college = _phase(plans.get_plan(db, _user(LEARNER))["document"], "col")["activities"]
        assert sorted(a["kind"] for a in college) == ["learning", "working", "working"]  # duplication over desync
        assert experiences.move_phase_activities(db)["phase_experiences_moved"] == 0


def test_r5_a_job_carries_its_career_into_each_phase_it_covers_for_the_budget():
    with _session() as db:
        _save(db, [COLLEGE, WORK])
        portfolio_service.create_timeline(TimelineEntryCreate(title="Vet tech", entry_type="employment", organization="Clinic", start_date="2028-01", is_current=True,
                                                              details={"plan": {"activity": {"kind": "working", "career": "29-2056.00"}}}), _user(LEARNER), db)
        document = plans.get_plan(db, _user(LEARNER))["document"]
        assert [a["career"] for pid in ("col", "work") for a in _phase(document, pid)["activities"]] == ["29-2056.00", "29-2056.00"]


def test_r6_experiences_made_in_phases_stay_off_the_public_portfolio_until_the_learner_shows_them():
    with _session() as db:
        _save(db, [{**COLLEGE, "activities": [JOB]}])
        [entry] = _timeline(db)
        assert _timeline(db, public_only=True) == []
        portfolio_service.update_timeline(entry.timeline_uuid, TimelineEntryUpdate(visibility="public", revision=entry.revision), _user(LEARNER), db)
        assert [e.timeline_uuid for e in _timeline(db, public_only=True)] == [entry.timeline_uuid]


def test_safety_someone_else_never_reads_a_learners_experiences_unless_the_learner_shares_their_plans():
    with _session() as db:
        _save(db, [{**COLLEGE, "activities": [JOB]}])
        assert plans.get_plan(db, _user(OTHER)) is None
        with pytest.raises(HTTPException) as refused:
            plans.shared_plan(db, _user(OTHER), "user_2")
        assert refused.value.status_code == 404
        _share_phases(db)
        shared = plans.shared_plan(db, _user(OTHER), "user_2")["plan"]["document"]
        assert [a["career_title"] for a in _phase(shared, "col")["activities"]] == ["Vet tech"]


def test_safety_someone_else_cant_change_or_remove_a_learners_experience():
    with _session() as db:
        _save(db, [{**COLLEGE, "activities": [JOB]}])
        [theirs] = _timeline(db)
        # Sending the learner's experience in their own plan makes them their own copy; the learner's is untouched.
        _save(db, [{**COLLEGE, "activities": [{**JOB, "employer": "Taken over", "experience_uuid": theirs.timeline_uuid}]}], user_id=OTHER)
        db.refresh(theirs)
        assert theirs.organization == "Eugene Animal Clinic" and theirs.status != "archived"
        assert [e.organization for e in _timeline(db, OTHER)] == ["Taken over"]
        # Saving their own plan without it can't remove the learner's.
        _save(db, [{**COLLEGE, "activities": []}], user_id=OTHER)
        db.refresh(theirs)
        assert theirs.status != "archived"
        # And the portfolio's own edits only reach the owner's entries.
        for change in (lambda: portfolio_service.update_timeline(theirs.timeline_uuid, TimelineEntryUpdate(title="Mine now", revision=theirs.revision), _user(OTHER), db),
                       lambda: portfolio_service.archive_timeline(theirs.timeline_uuid, theirs.revision, _user(OTHER), db)):
            with pytest.raises(HTTPException) as refused:
                change()
            assert refused.value.status_code == 404
        db.refresh(theirs)
        assert theirs.title == "Vet tech" and theirs.status != "archived"


def test_r2_copying_a_phase_into_a_new_option_doesnt_double_an_experience_its_dates_already_place_there():
    with _session() as db:
        _save(db, [COLLEGE])
        _portfolio_job(db, "2027-10", current=True)
        held = _phase(plans.get_plan(db, _user(LEARNER))["document"], "col")["activities"]
        option = {"id": "col2", "title": "Another college", "starts": "2027-09", "months": 24, "rank": 1, "activities": held}
        document = _save(db, [{**COLLEGE, "activities": held}, option])
        assert [len(_phase(document, pid)["activities"]) for pid in ("col", "col2")] == [1, 1] and len(_timeline(db)) == 1
