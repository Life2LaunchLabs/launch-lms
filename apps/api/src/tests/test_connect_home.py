"""TH-1 Connect home (v0.12.0): the learner's team, organizations and threads, every thread's context, All threads
by room, an organization's page and a person's page. Named after the Connect rules they prove."""

import pytest
from fastapi import HTTPException

from src.db.portfolio import Portfolio, PortfolioVisibility
from src.db.conversations import DirectChatOpen
from src.db.usergroups import UserGroup
from src.services.connect import chats, home, plan_thread, rooms
from src.services.school import chats as school_chats, group_chats
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _user
from src.tests.test_goal_assignments_admin import COACH
from src.tests.test_plan_thread import PARENT, _plan, _session, _team, _uuid

STRANGER = 99
KINDS = {"plan", "group_plan", "group", "inbox", "team", "staff"}


@pytest.fixture(autouse=True)
def _no_platform(monkeypatch):
    """Studio holds the lowest id in these fixtures, which would make it Life2Launch (CN-11 is tested in test_inbox_topics)."""
    from src.services.connect import topics

    monkeypatch.setattr(topics, "platform_org", lambda db: None)


def _denied(call, *args, **kwargs) -> int:
    with pytest.raises(HTTPException) as error:
        call(*args, **kwargs)
    return error.value.status_code


def _setup(db):
    """Lee has a plan from Studio, a team member (Pat), the group's chat, and a chat with Studio."""
    goal = _plan(db)
    _team(db, PARENT)
    plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
    uuid = _uuid(db, goal)
    chats.send(db, _user(COACH), uuid, "Welcome to the plan", room=rooms.MAIN)
    chats.send(db, _user(PARENT), uuid, "Proud of you", room=rooms.TEAM)
    chats.send(db, _user(COACH), uuid, "Keep an eye on Lee", room=rooms.STAFF)
    group = group_chats.group_chat(db, db.get(UserGroup, 1))
    chats.post(db, group, ADMIN, "Career fair Thursday")
    school = school_chats.school_chat(db, 1, LEARNER)
    chats.post(db, school, ADMIN, "Hi Lee, we're here if you need us")
    db.commit()
    return goal, uuid


def _titles(rows) -> list[str]:
    return [row["context"]["title"] for row in rows]


def test_cn02_every_thread_has_a_context():
    with _session() as db:
        goal, _ = _setup(db)
        rows = home.threads(db, _user(LEARNER))["threads"]
        assert rows and all(row["context"]["kind"] in KINDS and row["context"]["title"] for row in rows)
        by_kind = {row["context"]["kind"]: row["context"] for row in rows}
        assert by_kind["plan"]["title"] == goal.title and by_kind["plan"]["line"] == "Studio"
        assert by_kind["group"]["line"] == "Studio · Announcements"
        assert by_kind["inbox"]["line"] == "Studio · Inbox"


def test_cn03_learners_never_message_each_other_even_on_each_others_team():
    with _session() as db:
        _team(db, OTHER)  # Lee put Sam, another learner, on their team
        assert _denied(chats.open_direct, db, _user(LEARNER), DirectChatOpen(user_uuid="user_3")) == 403
        assert _denied(chats.open_direct, db, _user(OTHER), DirectChatOpen(user_uuid="user_2")) == 403
        # A chat from before the rule takes no new messages.
        old = chats._create_direct(db, LEARNER, OTHER, "active")
        db.commit()
        assert _denied(chats.send, db, _user(OTHER), old.conversation_uuid, "Hey") == 403


def test_cn04_staff_and_a_learner_never_have_a_one_to_one_thread():
    with _session() as db:
        _team(db, COACH)
        # Even on the learner's team, staff get no one-to-one thread with them.
        assert _denied(chats.open_direct, db, _user(COACH), DirectChatOpen(user_uuid="user_2")) == 403
        assert _denied(chats.open_direct, db, _user(LEARNER), DirectChatOpen(user_uuid="user_5")) == 403
        assert chats._direct(db, COACH, LEARNER) is None


def test_cn05_a_team_member_given_access_later_never_sees_earlier_team_messages():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        uuid = _uuid(db, goal)
        chats.send(db, _user(LEARNER), uuid, "Before Pat was here", room=rooms.TEAM)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        rows = home.threads(db, _user(PARENT), "team")["threads"]
        assert all((row["latest"] or {}).get("text") != "Before Pat was here" for row in rows)


def test_cn10_home_leads_with_the_team_then_organizations_then_recent_threads():
    with _session() as db:
        _setup(db)
        page = home.home(db, _user(LEARNER))
        assert list(page) == ["team", "teams", "invitations", "organizations", "recent", "more"]
        assert [person["name"] for person in page["team"]] == ["Pat Parent"]
        studio = next(org for org in page["organizations"] if org["slug"] == "studio")
        assert studio["plans"] == 1 and studio["unread"] > 0 and studio["line"].startswith("1 plan · ")
        assert len(page["recent"]) == 3


def test_cn12_recent_threads_is_the_inbox_newest_first_with_context_latest_line_and_unread():
    with _session() as db:
        _, uuid = _setup(db)
        rows = home.threads(db, _user(LEARNER))["threads"]
        assert _titles(rows)[0] == "Studio"  # the chat with Studio had the newest message
        plan = next(row for row in rows if row["conversation_uuid"] == uuid)
        assert plan["latest"]["who"] == "Pat Parent" and plan["latest"]["text"] == "Proud of you" and plan["unread"] == 2
        chats.mark_read(db, _user(LEARNER), uuid)
        assert next(row for row in home.threads(db, _user(LEARNER))["threads"] if row["conversation_uuid"] == uuid)["unread"] == 0


def test_cn13_an_organization_shows_its_details_and_the_learners_threads_with_it():
    with _session() as db:
        goal, _ = _setup(db)
        page = home.organization(db, _user(LEARNER), "org_1")
        assert page["org"]["name"] == "Studio" and [plan["goal_uuid"] for plan in page["plans"]] == [goal.goal_uuid]
        assert {row["context"]["kind"] for row in page["threads"]} == {"plan", "group", "inbox"}
        assert page["helping"] is False
        # Someone on the learner's team only helps here: the page says so, so it can fit them (FEED-729).
        theirs = home.organization(db, _user(PARENT), "org_1")
        assert theirs["helping"] is True and theirs["plans"] == [] and theirs["org"]["inbox_uuid"] is None
        # Someone with nothing to do with the organization gets nothing.
        assert _denied(home.organization, db, _user(STRANGER), "org_1") == 404


def test_cn13_a_new_learners_school_inbox_keeps_one_id_across_reads_and_opens():
    """DEV-359: right after joining, the inbox Connect shows is kept, so every read gives the same id and Ask opens it."""
    with _session() as db:
        _plan(db)
        db.commit()
        assert school_chats.find(db, 1, LEARNER) is None
        first = next(org for org in home.home(db, _user(LEARNER))["organizations"] if org["slug"] == "studio")["inbox_uuid"]
        db.rollback()  # a read request ends without a commit of its own
        page = home.organization(db, _user(LEARNER), "org_1")["org"]["inbox_uuid"]
        db.rollback()
        again = next(org for org in home.home(db, _user(LEARNER))["organizations"] if org["slug"] == "studio")["inbox_uuid"]
        assert first and first == page == again
        assert chats.get_chat(db, _user(LEARNER), first)  # opening it no longer 404s


def test_cn14_a_person_shows_who_they_are_and_shared_threads_but_no_private_chat_or_access():
    with _session() as db:
        _, uuid = _setup(db)
        page = home.person(db, _user(LEARNER), "parent")
        assert set(page) == {"person", "portfolio", "threads", "given"}
        assert page["person"]["name"] == "Pat Parent" and page["portfolio"] is None
        assert [row["conversation_uuid"] for row in page["threads"]] == [uuid]
        portfolio = db.get(Portfolio, 1)
        portfolio.visibility = PortfolioVisibility.PUBLIC
        db.add(portfolio)
        db.commit()
        assert home.person(db, _user(PARENT), "lee")["portfolio"] == {"username": "lee"}


def test_cn16_a_latest_line_from_a_room_other_than_main_thread_says_which_room():
    with _session() as db:
        _, uuid = _setup(db)
        # Lee's list: Pat's My team reply is the plan's latest line, so the row names My team.
        plan = next(row for row in home.threads(db, _user(LEARNER))["threads"] if row["conversation_uuid"] == uuid)
        assert plan["latest"]["text"] == "Proud of you" and plan["latest"]["room_name"] == "My team"
        # The same row on the organization's page.
        row = next(row for row in home.organization(db, _user(LEARNER), "org_1")["threads"] if row["conversation_uuid"] == uuid)
        assert row["latest"]["room_name"] == "My team"
        # Staff: their newest line is in Staff notes, named; a Main thread line names no room.
        staff = next(row for row in home.threads(db, _user(COACH))["threads"] if row["conversation_uuid"] == uuid)
        assert staff["latest"]["text"] == "Keep an eye on Lee" and staff["latest"]["room_name"] == "Staff notes"
        chats.send(db, _user(COACH), uuid, "See you Monday", room=rooms.MAIN)
        main = next(row for row in home.threads(db, _user(LEARNER))["threads"] if row["conversation_uuid"] == uuid)
        assert main["latest"]["text"] == "See you Monday" and main["latest"]["room_name"] is None


def test_cn16_staff_lists_name_the_room_of_a_staff_line():
    from src.services.school import feed

    for kind, room, label in (("goal", "staff", "Staff notes"), ("cohort", "staff", "Staff only"), ("school", "staff", "Staff only"),
                              ("goal", "team", "My team"), ("goal", "all", None), ("team", "team", None), ("staff", "all", None)):
        assert rooms.room_label(kind, room) == label
    message = {"preview": "Keep an eye on Lee", "room": "staff", "sender": {"name": "Casey Coach"}, "mine": False}
    assert feed._last_line(message, True, "goal") == "[Staff notes] Casey Coach: Keep an eye on Lee"
    assert feed._last_line({**message, "room": "all"}, True, "goal") == "Casey Coach: Keep an eye on Lee"


def test_cn20_all_threads_narrow_to_one_room():
    with _session() as db:
        _, uuid = _setup(db)
        main = home.threads(db, _user(LEARNER), "main")["threads"]
        team = home.threads(db, _user(LEARNER), "team")["threads"]
        assert next(row for row in main if row["conversation_uuid"] == uuid)["latest"]["text"] == "Welcome to the plan"
        assert [(row["conversation_uuid"], row["latest"]["text"]) for row in team] == [(uuid, "Proud of you")]
        staff = home.threads(db, _user(COACH), "staff")["threads"]
        assert next(row for row in staff if row["conversation_uuid"] == uuid)["latest"]["text"] == "Keep an eye on Lee"
        assert _denied(home.threads, db, _user(LEARNER), "coach") == 422


def test_cn20_staff_have_no_my_team_so_their_own_chats_sit_in_main_thread():
    with _session() as db:
        chat = chats._create_direct(db, COACH, PARENT, "active")
        db.commit()
        chats.send(db, _user(PARENT), chat.conversation_uuid, "Thanks for the call")
        uuids = lambda user, room: [row["conversation_uuid"] for row in home.threads(db, _user(user), room)["threads"]]  # noqa: E731
        # Staff choose Main thread, Staff only or Coach: the chat is in Main thread, not in a room they can't open.
        assert chat.conversation_uuid in uuids(COACH, "main")
        assert chat.conversation_uuid not in uuids(COACH, "team")
        # Someone who isn't staff keeps one-to-one chats in My team.
        assert chat.conversation_uuid in uuids(PARENT, "team")
        assert chat.conversation_uuid not in uuids(PARENT, "main")


def test_cn20_all_threads_tells_staff_from_any_organization_their_room_choice():
    """CN-20: the list says whether the viewer is staff anywhere, so a school's staff get Staff only even on the
    main site, where the current organization isn't their school; learners keep My team."""
    with _session() as db:
        _setup(db)
        assert home.threads(db, _user(COACH), "main")["staff"] is True
        assert home.threads(db, _user(LEARNER), "main")["staff"] is False
        assert home.threads(db, _user(PARENT), "team")["staff"] is False


def test_the_safety_rules_hold_over_the_api_for_the_wrong_person():
    """CN-03, CN-04, CN-05, CN-33, CN-112 through the routes: nothing leaks to the wrong person."""
    import asyncio

    import httpx
    from fastapi import FastAPI

    from src.core.events.database import get_db_session
    from src.routers import connect as connect_router
    from src.security.auth import get_authenticated_user

    with _session() as db:
        _, uuid = _setup(db)
        _team(db, OTHER)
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

        texts = lambda response: [(row["latest"] or {}).get("text") for row in response.json()["threads"]]  # noqa: E731
        # CN-03: a learner can't open a chat with another learner.
        assert call(LEARNER, "POST", "/connect/chats/direct", json={"user_uuid": "user_3"}).status_code == 403
        # CN-33 / CN-112: the learner's lists never show Staff only lines; staff lists never show My team lines.
        assert "Keep an eye on Lee" not in texts(call(LEARNER, "GET", "/connect/threads?room=staff"))
        recent = [(row["latest"] or {}).get("text") for row in call(LEARNER, "GET", "/connect/home").json()["recent"]]
        assert "Keep an eye on Lee" not in texts(call(LEARNER, "GET", "/connect/threads")) + recent
        assert "Proud of you" not in texts(call(COACH, "GET", "/connect/threads?room=team")) + texts(call(COACH, "GET", "/connect/threads"))
        assert "Proud of you" not in texts(call(PARENT, "GET", "/connect/threads?room=main"))
        # CN-13 / CN-14: pages of an organization or person you have nothing to do with are not there.
        assert call(STRANGER, "GET", "/connect/organizations/org_1").status_code == 404
        assert "chat_uuid" not in call(LEARNER, "GET", "/connect/people/parent/threads").json()
