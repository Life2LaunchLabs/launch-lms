"""PL-14 comparison rules (TR-21 to TR-23), named after the rule each test proves."""

import pytest
from fastapi import HTTPException

from src.services.life_plans import threshold_compare as cmp
from src.services.life_plans import thresholds as th
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _user
from src.tests.test_threshold_rules import _api, _session, _share_phases


def test_tr21_the_learner_rates_how_each_option_fits_their_own_values():
    with _session() as db:
        me = _user(LEARNER)
        view = cmp.set_values(db, me, "senior", cmp.ValuesBody(values=["Family", " family ", "Freedom", ""]))
        assert view["values"] == ["Family", "Freedom"]
        view = cmp.rate(db, me, "senior", cmp.RatingBody(option="job", value="Family", fit="partly"))
        view = cmp.rate(db, me, "senior", cmp.RatingBody(option="trades", value="Family", fit="fits"))
        assert view["ratings"] == {"job": {"Family": "partly"}, "trades": {"Family": "fits"}}
        # Clearing a rating, and rating a value the learner hasn't added, which is refused.
        assert cmp.rate(db, me, "senior", cmp.RatingBody(option="job", value="Family"))["ratings"]["job"] == {}
        with pytest.raises(HTTPException) as refused:
            cmp.rate(db, me, "senior", cmp.RatingBody(option="job", value="Money", fit="fits"))
        assert refused.value.status_code == 422


def test_tr21_notes_are_the_learners_own_words_per_option_and_only_for_options_after_the_phase():
    with _session() as db:
        me = _user(LEARNER)
        view = cmp.note(db, me, "senior", cmp.OptionTextBody(option="job", text="  Uncle Ray says the pay is real. "))
        assert view["notes"] == {"job": "Uncle Ray says the pay is real."}
        assert cmp.note(db, me, "senior", cmp.OptionTextBody(option="job", text=""))["notes"] == {}
        with pytest.raises(HTTPException):
            cmp.note(db, me, "senior", cmp.OptionTextBody(option="later", text="Not an option here"))


def test_tr21_the_app_suggests_skills_only_from_what_it_knows():
    with _session() as db:
        # No pathway result and no values in the portfolio: nothing is guessed.
        assert th.get(db, _user(LEARNER), "senior")["me"] == {"values": [], "pathway": None}


def test_tr22_what_it_takes_to_get_in_can_be_filled_in_from_the_comparison():
    with _session() as db:
        view = cmp.getting_in(db, _user(LEARNER), "senior", cmp.OptionTextBody(option="trades", text="Math test in Feb, interview"))
        assert view["getting_in"] == {"trades": "Math test in Feb, interview"}


def test_tr23_choosing_in_the_comparison_finishes_valuing():
    with _session() as db:
        me = _user(LEARNER)
        th.open_at(db, me, "senior", th.OpenAtBody(section="valuing"))
        view = th.choose(db, me, "senior", th.ChoiceBody(choice="job", backup="trades"))
        assert view["choice"] == "job" and view["backup"] == "trades"
        assert view["next"] == "execution" and view["can_unlock"]


def test_tr18_staff_cannot_read_or_write_the_comparison():
    with _session() as db:
        cmp.note(db, _user(LEARNER), "senior", cmp.OptionTextBody(option="job", text="Private thought"))
        staff = _api(db, ADMIN)
        assert staff.get("/life/shared/user_2/thresholds/senior").status_code == 404
        # Writing as staff only ever touches staff's own plan, which has no such phase.
        assert staff.put("/life/plan/thresholds/senior/notes", json={"option": "job", "text": "Changed"}).status_code == 404
        assert th.get(db, _user(LEARNER), "senior")["notes"] == {"job": "Private thought"}


def test_tr18_a_shared_person_sees_the_comparison_but_cannot_change_it():
    with _session() as db:
        _share_phases(db)
        cmp.note(db, _user(LEARNER), "senior", cmp.OptionTextBody(option="job", text="Feels right"))
        friend = _api(db, OTHER)
        seen = friend.get("/life/shared/user_2/thresholds/senior")
        assert seen.status_code == 200 and seen.json()["notes"] == {"job": "Feels right"} and "me" not in seen.json()
        assert friend.put("/life/plan/thresholds/senior/ratings", json={"option": "job", "value": "Family", "fit": "fits"}).status_code == 404
