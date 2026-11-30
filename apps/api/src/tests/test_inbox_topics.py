"""TH-2 Reach a real person at an organization (v0.12.0): every organization's inbox and Life2Launch's, split into
topics the learner starts. Named after the Connect rules they prove."""

import pytest
from fastapi import HTTPException

from src.db.conversations import DirectChatOpen
from src.db.organizations import Organization
from src.db.user_organizations import UserOrganization
from src.db.users import User
from src.services.connect import chats, home, people, topics
from src.services.school import chats as school_chats
from src.tests.test_goal_assignments_admin import COACH
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _user
from src.tests.test_plan_thread import PARENT, _session as _thread_session, _team

L2L_STAFF = 20
NEWCOMER = 21


L2L_ORG = 50


@pytest.fixture(autouse=True)
def _platform(monkeypatch):
    """Life2Launch is the platform's owner organization (the lowest id). Studio holds id 1 in these fixtures, so point at it."""
    from sqlmodel import select

    monkeypatch.setattr(topics, "platform_org", lambda db: db.exec(select(Organization).where(Organization.id == L2L_ORG)).first())


def _session():
    """Studio (org 1) plus Life2Launch, the platform organization, with one of its staff."""
    db = _thread_session()
    db.add(Organization(id=L2L_ORG, org_uuid="org_l2l", name="Life2Launch", slug="life2launch", email="hi@example.com", creation_date=NOW, update_date=NOW))
    db.add_all([
        User(id=L2L_STAFF, user_uuid="user_20", username="priya", email="priya@example.com", first_name="Priya", last_name="Staff", creation_date=NOW, update_date=NOW),
        User(id=NEWCOMER, user_uuid="user_21", username="nova", email="nova@example.com", first_name="Nova", last_name="New", creation_date=NOW, update_date=NOW),
    ])
    db.add(UserOrganization(user_id=L2L_STAFF, org_id=L2L_ORG, role_id=1, creation_date=NOW, update_date=NOW))
    db.commit()
    return db


def _denied(call, *args) -> int:
    with pytest.raises(HTTPException) as error:
        call(*args)
    return error.value.status_code


def _studio_inbox(db) -> str:
    conversation = school_chats.school_chat(db, 1, LEARNER)
    db.commit()
    return conversation.conversation_uuid


def test_cn11_your_organizations_lists_every_organization_plus_life2launch_even_with_none():
    with _session() as db:
        page = home.home(db, _user(LEARNER))
        assert [org["name"] for org in page["organizations"]] == ["Studio", "Life2Launch"]
        assert all(org["inbox_uuid"] for org in page["organizations"])
        assert all("unread" in org and "line" in org for org in page["organizations"])
        alone = home.home(db, _user(NEWCOMER))
        assert [(org["name"], org["line"]) for org in alone["organizations"]] == [("Life2Launch", "Ask us anything")]


def test_cn60_the_learner_starts_a_topic_for_each_subject_in_an_inbox():
    with _session() as db:
        uuid = _studio_inbox(db)
        first = topics.start(db, _user(LEARNER), uuid, "Do you know any robotics internships near Salem this summer?")
        topics.start(db, _user(LEARNER), uuid, "Login help\nI can't sign in on my phone.")
        topics.reply(db, _user(ADMIN), uuid, first["topic_uuid"], "Yes! Two near Salem, both paid.")
        page = topics.inbox(db, _user(LEARNER), uuid)
        assert [row["title"] for row in page["topics"]] == ["Do you know any robotics internships near Salem this summer?", "Login help"]
        internship = page["topics"][0]
        assert internship["answered_by"] == ["Tea Cher"] and internship["count"] == 2 and internship["unread"] == 1
        assert [item["body"] for item in topics.topic(db, _user(LEARNER), uuid, first["topic_uuid"])["messages"]] == [
            "Do you know any robotics internships near Salem this summer?", "Yes! Two near Salem, both paid."]
        # Only the learner starts topics; staff answer in theirs.
        assert _denied(topics.start, db, _user(ADMIN), uuid, "A new subject") == 403


def test_cn61_an_inbox_topic_is_never_read_by_the_learners_team_or_other_learners():
    with _session() as db:
        _team(db, PARENT)
        uuid = _studio_inbox(db)
        started = topics.start(db, _user(LEARNER), uuid, "Can I switch groups?")
        for wrong in (PARENT, OTHER):
            assert _denied(topics.inbox, db, _user(wrong), uuid) in (403, 404)
            assert _denied(topics.topic, db, _user(wrong), uuid, started["topic_uuid"]) in (403, 404)
            assert _denied(topics.reply, db, _user(wrong), uuid, started["topic_uuid"], "Hi") in (403, 404)
            assert _denied(chats.get_chat, db, _user(wrong), uuid) in (403, 404)
            assert all(row["conversation_uuid"] != uuid for row in home.threads(db, _user(wrong))["threads"])


def test_cn62_an_inbox_topic_is_never_a_private_chat_with_one_staff_member():
    with _session() as db:
        # Coach manages learners, so they answer Studio's inbox too.
        membership = db.exec(UserOrganization.__table__.select().where(UserOrganization.user_id == COACH)).first()
        db.execute(UserOrganization.__table__.update().where(UserOrganization.id == membership.id).values(permissions=["manage_learners"]))
        db.commit()
        uuid = _studio_inbox(db)
        started = topics.start(db, _user(LEARNER), uuid, "Who do I ask about credits?")
        topics.reply(db, _user(COACH), uuid, started["topic_uuid"], "I can help with that.")
        # Every answerer reads the whole topic, including what another staff member wrote.
        assert [item["body"] for item in topics.topic(db, _user(ADMIN), uuid, started["topic_uuid"])["messages"]] == ["Who do I ask about credits?", "I can help with that."]
        # Staff can't take it private: no one-to-one thread with the learner, even one who lets people find them.
        people.update_settings(db, _user(LEARNER), True)
        assert _denied(chats.open_direct, db, _user(COACH), DirectChatOpen(user_uuid="user_2")) == 403
        assert chats._direct(db, COACH, LEARNER) is None


def test_cn63_life2launchs_inbox_is_there_from_the_first_visit_and_its_team_answers():
    with _session() as db:
        page = home.home(db, _user(NEWCOMER))
        uuid = page["organizations"][0]["inbox_uuid"]
        assert uuid and home.organization(db, _user(NEWCOMER), "org_l2l")["org"]["inbox_uuid"] == uuid
        started = topics.start(db, _user(NEWCOMER), uuid, "Login help")
        topics.reply(db, _user(L2L_STAFF), uuid, started["topic_uuid"], "You're all set. Try logging in again.")
        assert topics.inbox(db, _user(NEWCOMER), uuid)["topics"][0]["answered_by"] == ["Priya Staff"]
        # Staff of another organization don't read it.
        assert _denied(topics.inbox, db, _user(COACH), uuid) in (403, 404)


def test_the_inbox_safety_rules_hold_over_the_api_for_the_wrong_person():
    """CN-61 and CN-62 through the routes: the learner's team and other learners get nothing."""
    import asyncio

    import httpx
    from fastapi import FastAPI

    from src.core.events.database import get_db_session
    from src.routers import connect as connect_router
    from src.security.auth import get_authenticated_user

    with _session() as db:
        _team(db, PARENT)
        uuid = _studio_inbox(db)
        started = topics.start(db, _user(LEARNER), uuid, "Private question")
        who = {"id": LEARNER}
        app = FastAPI()
        app.include_router(connect_router.router, prefix="/connect")
        app.dependency_overrides[get_db_session] = lambda: db
        app.dependency_overrides[get_authenticated_user] = lambda: _user(who["id"])

        def call(user_id: int, method: str, url: str, **kwargs):
            who["id"] = user_id

            async def go():
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
                    return await http.request(method, url, **kwargs)
            return asyncio.run(go())

        topic = started["topic_uuid"]
        for wrong in (PARENT, OTHER, COACH):
            assert call(wrong, "GET", f"/connect/inboxes/{uuid}").status_code in (403, 404)
            assert call(wrong, "GET", f"/connect/inboxes/{uuid}/topics/{topic}").status_code in (403, 404)
            assert call(wrong, "POST", f"/connect/inboxes/{uuid}/topics/{topic}/messages", json={"body": "Hi"}).status_code in (403, 404)
        assert call(ADMIN, "GET", f"/connect/inboxes/{uuid}/topics/{topic}").json()["messages"][0]["body"] == "Private question"
