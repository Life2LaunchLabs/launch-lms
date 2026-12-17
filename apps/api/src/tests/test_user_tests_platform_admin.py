"""C-12 (DEV-379): a platform_admin test persona opens Platform pages on the test site, and nowhere else.

Each test is named after the rule it proves. The safety rules try the forbidden thing as the wrong person.
"""

import asyncio

import pytest
from fastapi import HTTPException
from sqlmodel import select
from src.db.user_organizations import UserOrganization
from src.db.users import PublicUser, User
from src.security.rbac.constants import USER_ROLE_ID
from src.security.superadmin import is_user_superadmin, require_superadmin
from src.services.user_tests import sessions, tickets
from src.tests import test_user_tests as base
from src.tests.test_user_tests import _cohort, _persona

db = base.db  # the shared fixture


def _public(db, user_id: int) -> PublicUser:
    return PublicUser(**db.get(User, user_id).model_dump())


def _platform_gate(db, user_id: int) -> PublicUser:
    return asyncio.run(require_superadmin(current_user=_public(db, user_id), db_session=db))


def test_C12_a_platform_admin_persona_is_a_main_org_learner_with_the_platform_flag(db):
    cohort = _cohort(db)
    pat = _persona(db, cohort["cohort_uuid"], first_name="Pat", start_state="platform_admin")
    memberships = db.exec(select(UserOrganization).where(UserOrganization.user_id == pat["user_id"])).all()
    assert [(m.org_id, m.role_id) for m in memberships] == [(1, USER_ROLE_ID)]
    assert db.get(User, pat["user_id"]).is_superadmin is True
    assert pat["start_state"] == "platform_admin"


def test_C12_a_platform_admin_persona_passes_the_platform_gate_where_user_tests_are_on(db):
    cohort = _cohort(db)
    pat = _persona(db, cohort["cohort_uuid"], first_name="Pat", start_state="platform_admin")
    assert is_user_superadmin(pat["user_id"], db)
    assert _platform_gate(db, pat["user_id"]).id == pat["user_id"]


def test_C12_the_same_persona_is_refused_platform_pages_where_user_tests_are_off(db, monkeypatch):
    cohort = _cohort(db)
    pat = _persona(db, cohort["cohort_uuid"], first_name="Pat", start_state="platform_admin")
    monkeypatch.setenv("LAUNCHLMS_USER_TESTS_ENABLED", "false")  # production: user tests are never on there
    assert not is_user_superadmin(pat["user_id"], db)
    with pytest.raises(HTTPException) as refused:
        _platform_gate(db, pat["user_id"])
    assert refused.value.status_code == 403


def test_C12_any_test_address_flagged_platform_admin_is_refused_where_user_tests_are_off(db, monkeypatch):
    """Even a row copied into a site with user tests off (no persona, no cohort) gets no platform access."""
    db.add(User(id=50, username="stray", first_name="S", last_name="T", email="stray@test.life2launch.app",
                user_uuid="user_50", is_superadmin=True, creation_date="", update_date=""))
    db.commit()
    monkeypatch.setenv("LAUNCHLMS_USER_TESTS_ENABLED", "false")
    with pytest.raises(HTTPException) as refused:
        _platform_gate(db, 50)
    assert refused.value.status_code == 403


def test_C12_ordinary_personas_and_real_learners_stay_out_of_platform_pages(db):
    cohort = _cohort(db)
    maya = _persona(db, cohort["cohort_uuid"])
    owner = _persona(db, cohort["cohort_uuid"], first_name="Rivera", start_state="org_owner")
    for user_id in (maya["user_id"], owner["user_id"], 2):
        with pytest.raises(HTTPException) as refused:
            _platform_gate(db, user_id)
        assert refused.value.status_code == 403


def test_C12_a_platform_admin_persona_never_runs_user_tests(db):
    cohort = _cohort(db)
    pat = _persona(db, cohort["cohort_uuid"], first_name="Pat", start_state="platform_admin")
    maya = _persona(db, cohort["cohort_uuid"])
    assert not sessions.is_platform_admin(pat["user_id"], db)
    with pytest.raises(HTTPException) as refused:
        tickets.mint(db, pat["user_id"], maya["user_id"])  # opening another persona as the operator
    assert refused.value.status_code == 403

