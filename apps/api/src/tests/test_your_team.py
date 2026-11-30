"""TH-3 Bring my own people into my plans (v0.12.0): Your team, its invitations, what each member sees, and the team
thread with its topics. Named after the Connect rules they prove."""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.conversations import ConversationTopicMember
from src.db.portfolio import Portfolio
from src.db.portfolio_people import PortfolioPerson
from src.db.users import User
from src.services import portfolio_people
from src.services.connect import chats, home, plan_thread, rooms, team, team_thread
from src.tests.test_goal_assignments_admin import COACH
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _user
from src.tests.test_plan_thread import PARENT, _plan, _session as _thread_session

MENTOR = 8


def _session():
    """A learner with a portfolio, a parent and a mentor who aren't on anyone's team yet, and Studio's staff."""
    db = _thread_session()
    db.add(User(id=MENTOR, user_uuid="user_8", username="dee", email="dee@example.com", first_name="Coach", last_name="Dee", creation_date=NOW, update_date=NOW))
    db.commit()
    return db


def _denied(call, *args) -> int:
    with pytest.raises(HTTPException) as error:
        call(*args)
    return error.value.status_code


def _join(db, *user_ids: int) -> None:
    """The learner invites each person and they accept (CN-50, CN-51)."""
    for user_id in user_ids:
        team.invite(db, _user(LEARNER), db.get(User, user_id).email)
        team.answer(db, _user(user_id), "user_2", True)


def _thread(db) -> str:
    return team.overview(db, _user(LEARNER))["thread_uuid"]


def _portfolio(db) -> Portfolio:
    return db.exec(select(Portfolio).where(Portfolio.user_id == LEARNER)).one()


def _mail(monkeypatch) -> list[tuple[str, str]]:
    from src.services.email import utils

    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(utils, "send_email", lambda to, subject, body: sent.append((to, body)))
    return sent


def test_cn50_your_team_is_the_people_the_learner_invited_by_email_or_username_and_never_staff_on_their_own(monkeypatch):
    sent = _mail(monkeypatch)
    with _session() as db:
        _plan(db)  # Coach is staff on the learner's plan, which doesn't put them on the team.
        assert team.overview(db, _user(LEARNER))["members"] == []
        team.invite(db, _user(LEARNER), "parent@example.com")
        page = team.invite(db, _user(LEARNER), "@coach")
        assert [item["user"]["id"] for item in page["waiting"]] == [PARENT, COACH]
        # Each invited person is emailed (CN-50).
        assert [to for to, _ in sent] == ["parent@example.com", db.get(User, COACH).email]
        assert _denied(team.invite, db, _user(LEARNER), "@lee") == 422
        assert _denied(team.invite, db, _user(LEARNER), "@nobody") == 404


def test_cn50_inviting_an_email_with_no_account_emails_it_and_waits_until_they_sign_up(monkeypatch):
    sent = _mail(monkeypatch)
    with _session() as db:
        page = team.invite(db, _user(LEARNER), "Mom@Example.org")
        assert [item["user"]["name"] for item in page["waiting"]] == ["Mom@Example.org"]
        assert sent[-1][0] == "Mom@Example.org" and "/signup?" in sent[-1][1]
        # Resend emails it again.
        team.resend(db, _user(LEARNER), page["waiting"][0]["user"]["user_uuid"])
        assert len(sent) == 2
        # Once they have an account with that address, the invitation is theirs to answer (CN-51), and nothing more before.
        db.add(User(id=9, user_uuid="user_9", username="mom", email="mom@example.org", first_name="Mo", last_name="Mom", creation_date=NOW, update_date=NOW))
        db.commit()
        assert [item["learner"]["id"] for item in home.home(db, _user(9))["invitations"]] == [LEARNER]
        assert portfolio_people.role_for(db, _portfolio(db), 9) is None
        assert team.overview(db, _user(LEARNER))["waiting"][0]["user"]["id"] == 9
        team.answer(db, _user(9), "user_2", True)
        assert [item["user"]["id"] for item in team.overview(db, _user(LEARNER))["members"]] == [9]
        # Someone else signing up gets nothing from it.
        assert home.home(db, _user(PARENT))["invitations"] == []


def test_cn51_an_invited_person_joins_only_after_accepting_then_each_appears_in_the_others_connect():
    with _session() as db:
        goal = _plan(db)
        team.invite(db, _user(LEARNER), "parent@example.com")
        # Before accepting they're on no team and get nothing.
        assert home.home(db, _user(LEARNER))["team"] == []
        assert [item["learner"]["id"] for item in home.home(db, _user(PARENT))["invitations"]] == [LEARNER]
        assert portfolio_people.role_for(db, _portfolio(db), PARENT) is None
        assert _denied(plan_thread.set_team_access, db, _user(LEARNER), goal.goal_uuid, "user_7", "view") == 422
        team.answer(db, _user(PARENT), "user_2", True)
        assert [person["id"] for person in home.home(db, _user(LEARNER))["team"]] == [PARENT]
        assert [person["id"] for person in home.home(db, _user(PARENT))["teams"]] == [LEARNER]
        assert home.home(db, _user(PARENT))["invitations"] == []
        # Declining just makes the invitation go away.
        team.invite(db, _user(LEARNER), "dee@example.com")
        team.answer(db, _user(MENTOR), "user_2", False)
        assert team.overview(db, _user(LEARNER))["waiting"] == [] and home.home(db, _user(MENTOR))["teams"] == []
        assert _denied(team.answer, db, _user(MENTOR), "user_2", True) == 404


def test_cn52_the_learner_starts_team_topics_and_picks_whos_in_them_and_talk_with_one_member_is_a_topic():
    with _session() as db:
        _join(db, PARENT, MENTOR)
        uuid = _thread(db)
        visits = team_thread.start_topic(db, _user(LEARNER), uuid, "College visits", ["user_7"])
        team_thread.post(db, _user(PARENT), uuid, "Saturday works for the campus tour.", visits["topic_uuid"])
        team_thread.post(db, _user(MENTOR), uuid, "Proud of you for placing third!")
        # The parent reads the topic; the mentor, who isn't in it, doesn't see it anywhere.
        assert [item["body"] for item in team_thread.topic(db, _user(PARENT), uuid, visits["topic_uuid"])["messages"]] == ["Saturday works for the campus tour."]
        assert _denied(team_thread.topic, db, _user(MENTOR), uuid, visits["topic_uuid"]) == 404
        assert _denied(team_thread.post, db, _user(MENTOR), uuid, "Me too", visits["topic_uuid"]) == 404
        assert team_thread.thread(db, _user(MENTOR), uuid)["topics"] == []
        assert "Saturday works for the campus tour." not in [item["body"] for item in chats.get_chat(db, _user(MENTOR), uuid)["messages"]]
        assert [row["title"] for row in team_thread.thread(db, _user(LEARNER), uuid)["topics"]] == ["College visits"]
        assert team_thread.topic(db, _user(LEARNER), uuid, visits["topic_uuid"])["notice"] == "Just you and Pat Parent. Coach Dee can’t see this topic."
        assert team_thread.topic(db, _user(PARENT), uuid, visits["topic_uuid"])["notice"] == "Just you and Lee Arner. Coach Dee can’t see this topic."
        # Talk with one member is a topic with just them, the same from either side, and never a direct thread.
        mine = team_thread.with_member(db, _user(LEARNER), "user_8")
        theirs = team_thread.with_member(db, _user(MENTOR), "user_2")
        assert mine == theirs and mine["conversation_uuid"] == uuid
        assert team_thread.topic(db, _user(MENTOR), uuid, mine["topic_uuid"])["title"] == "Lee Arner"
        assert team_thread.topic(db, _user(LEARNER), uuid, mine["topic_uuid"])["title"] == "Coach Dee"
        assert chats._direct(db, LEARNER, MENTOR) is None
        # Only the learner starts topics, and only with people on their team.
        assert _denied(team_thread.start_topic, db, _user(PARENT), uuid, "Surprise party", ["user_8"]) == 403
        assert _denied(team_thread.start_topic, db, _user(LEARNER), uuid, "Homework", ["user_3"]) == 422


def test_cn53_the_learner_sets_each_members_private_portfolio_and_plan_access():
    with _session() as db:
        goal = _plan(db)
        _join(db, PARENT)
        # A new member sees nothing until the learner says so.
        assert portfolio_people.role_for(db, _portfolio(db), PARENT) is None
        assert next(item for item in team.access(db, _user(LEARNER), "user_7")["plans"] if item["goal_uuid"] == goal.goal_uuid)["level"] == "off"
        page = team.set_portfolio(db, _user(LEARNER), "user_7", True, True)
        assert page["portfolio"] == {"see": True, "comment": True} and portfolio_people.role_for(db, _portfolio(db), PARENT) == "commenter"
        team.set_portfolio(db, _user(LEARNER), "user_7", True, False)
        assert portfolio_people.role_for(db, _portfolio(db), PARENT) == "viewer"
        page = team.set_plan(db, _user(LEARNER), "user_7", goal.goal_uuid, "comment")
        assert next(item for item in page["plans"] if item["goal_uuid"] == goal.goal_uuid)["level"] == "comment"
        assert rooms.TEAM in rooms.rooms_of(db, goal, PARENT)
        assert team.overview(db, _user(LEARNER))["members"][0]["sees"] == "portfolio and 1 plan"


def test_cn53_no_one_but_the_learner_changes_what_a_member_sees():
    with _session() as db:
        goal = _plan(db)
        _join(db, PARENT)
        for wrong in (PARENT, COACH, ADMIN, OTHER):
            assert _denied(team.access, db, _user(wrong), "user_7") == 404
            assert _denied(team.set_portfolio, db, _user(wrong), "user_7", True, True) == 404
            assert _denied(team.set_plan, db, _user(wrong), "user_7", goal.goal_uuid, "comment") == 404
            assert _denied(plan_thread.set_team_access, db, _user(wrong), goal.goal_uuid, "user_7", "comment") == 403
        assert portfolio_people.role_for(db, _portfolio(db), PARENT) is None and rooms.TEAM not in rooms.rooms_of(db, goal, PARENT)


def test_cn54_turning_a_members_portfolio_or_plan_off_takes_effect_at_once():
    with _session() as db:
        goal = _plan(db)
        _join(db, PARENT)
        team.set_portfolio(db, _user(LEARNER), "user_7", True, True)
        team.set_plan(db, _user(LEARNER), "user_7", goal.goal_uuid, "view")
        team.set_portfolio(db, _user(LEARNER), "user_7", False, True)
        team.set_plan(db, _user(LEARNER), "user_7", goal.goal_uuid, "off")
        assert portfolio_people.role_for(db, _portfolio(db), PARENT) is None
        assert rooms.rooms_of(db, goal, PARENT) == set()
        assert _denied(plan_thread.thread, db, _user(PARENT), goal.goal_uuid) == 404


def test_cn55_removing_a_member_takes_away_all_their_access_and_every_topic_but_keeps_their_messages():
    with _session() as db:
        goal = _plan(db)
        _join(db, PARENT, MENTOR)
        team.set_portfolio(db, _user(LEARNER), "user_7", True, True)
        team.set_plan(db, _user(LEARNER), "user_7", goal.goal_uuid, "comment")
        uuid = _thread(db)
        visits = team_thread.start_topic(db, _user(LEARNER), uuid, "College visits", ["user_7", "user_8"])
        team_thread.post(db, _user(PARENT), uuid, "Saturday works.", visits["topic_uuid"])
        team.remove(db, _user(LEARNER), "user_7")
        assert portfolio_people.role_for(db, _portfolio(db), PARENT) is None
        assert rooms.rooms_of(db, goal, PARENT) == set()
        assert _denied(chats.get_chat, db, _user(PARENT), uuid) == 404
        assert _denied(team_thread.topic, db, _user(PARENT), uuid, visits["topic_uuid"]) == 404
        assert not db.exec(select(ConversationTopicMember).where(ConversationTopicMember.user_id == PARENT)).all()
        assert not db.exec(select(PortfolioPerson).where(PortfolioPerson.user_id == PARENT)).all()
        kept = team_thread.topic(db, _user(LEARNER), uuid, visits["topic_uuid"])["messages"]
        assert [(item["body"], item["former"]) for item in kept] == [("Saturday works.", True)]
        assert all(row["conversation_uuid"] != uuid for row in home.threads(db, _user(PARENT))["threads"])


def test_cn33_staff_never_see_a_learners_team_thread():
    with _session() as db:
        _plan(db)
        _join(db, PARENT)
        uuid = _thread(db)
        team_thread.post(db, _user(PARENT), uuid, "Family dinner Sunday?")
        for staff in (COACH, ADMIN):
            assert _denied(chats.get_chat, db, _user(staff), uuid) == 404
            assert _denied(team_thread.thread, db, _user(staff), uuid) == 404
            assert _denied(team_thread.post, db, _user(staff), uuid, "Hi") == 404
            assert all(row["conversation_uuid"] != uuid for row in home.threads(db, _user(staff))["threads"])


def test_cn56_a_team_member_opens_the_learner_and_sees_what_they_were_given():
    with _session() as db:
        goal = _plan(db)
        _join(db, PARENT, MENTOR)
        team.set_portfolio(db, _user(LEARNER), "user_7", True, True)
        team.set_plan(db, _user(LEARNER), "user_7", goal.goal_uuid, "view")
        given = home.person(db, _user(PARENT), "lee")["given"]
        assert given["portfolio"] == {"username": "lee", "can_comment": True}
        assert [(item["goal_uuid"], item["level"]) for item in given["plans"]] == [(goal.goal_uuid, "view")]
        # The mentor was given nothing; someone off the team gets no "given" at all.
        assert home.person(db, _user(MENTOR), "lee")["given"] == {"portfolio": None, "plans": []}
        assert home.person(db, _user(OTHER), "lee")["given"] is None


def test_the_team_safety_rules_hold_over_the_api_for_the_wrong_person():
    """CN-33, CN-53, CN-54 and CN-55 through the routes: staff, other learners and removed members get nothing."""
    import asyncio

    import httpx
    from fastapi import FastAPI

    from src.core.events.database import get_db_session
    from src.routers import connect as connect_router
    from src.security.auth import get_authenticated_user

    with _session() as db:
        goal = _plan(db)
        _join(db, PARENT, MENTOR)
        uuid = _thread(db)
        visits = team_thread.start_topic(db, _user(LEARNER), uuid, "College visits", ["user_7"])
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

        topic = visits["topic_uuid"]
        # CN-33: staff read nothing of the team thread.
        for staff in (COACH, ADMIN):
            assert call(staff, "GET", f"/connect/team/threads/{uuid}").status_code == 404
            assert call(staff, "GET", f"/connect/chats/{uuid}").status_code == 404
        # CN-52: a member not in a topic can't open it.
        assert call(MENTOR, "GET", f"/connect/team/threads/{uuid}/topics/{topic}").status_code == 404
        # CN-53: only the learner changes what a member sees.
        for wrong in (PARENT, MENTOR, COACH, OTHER):
            assert call(wrong, "PUT", "/connect/team/members/user_7/portfolio", json={"see": True, "comment": True}).status_code == 404
            assert call(wrong, "PUT", f"/connect/team/members/user_7/plans/{goal.goal_uuid}", json={"level": "comment"}).status_code == 404
            assert call(wrong, "DELETE", "/connect/team/members/user_8").status_code == 404
        assert portfolio_people.role_for(db, _portfolio(db), PARENT) is None
        # CN-54: off is off at once.
        assert call(LEARNER, "PUT", f"/connect/team/members/user_7/plans/{goal.goal_uuid}", json={"level": "view"}).status_code == 200
        assert call(PARENT, "GET", f"/connect/plans/{goal.goal_uuid}/thread").status_code == 200
        assert call(LEARNER, "PUT", f"/connect/team/members/user_7/plans/{goal.goal_uuid}", json={"level": "off"}).status_code == 200
        assert call(PARENT, "GET", f"/connect/plans/{goal.goal_uuid}/thread").status_code == 404
        # CN-55: a removed member reads none of it.
        assert call(LEARNER, "DELETE", "/connect/team/members/user_7").status_code == 200
        assert call(PARENT, "GET", f"/connect/team/threads/{uuid}").status_code == 404
        assert call(PARENT, "GET", f"/connect/team/threads/{uuid}/topics/{topic}").status_code == 404
        assert call(PARENT, "POST", f"/connect/team/threads/{uuid}/messages", json={"body": "Hello?"}).status_code == 404


def test_cn55_a_removed_members_earlier_my_team_messages_in_a_plan_stay_marked():
    with _session() as db:
        goal = _plan(db)
        _join(db, PARENT, MENTOR)
        team.set_plan(db, _user(LEARNER), "user_7", goal.goal_uuid, "comment")
        team.set_plan(db, _user(LEARNER), "user_8", goal.goal_uuid, "comment")
        uuid = chats.list_chats(db, _user(PARENT))["chats"][0]["conversation_uuid"]
        chats.send(db, _user(PARENT), uuid, "Proud of you", room=rooms.TEAM)
        chats.send(db, _user(MENTOR), uuid, "Me too", room=rooms.TEAM)
        team.remove(db, _user(LEARNER), "user_7")
        feed = plan_thread.room(db, _user(LEARNER), goal.goal_uuid, rooms.TEAM)["messages"]
        assert [(item["body"], item["former"]) for item in feed if item["kind"] == "text"] == [("Proud of you", True), ("Me too", False)]
        # Nothing is marked in other rooms.
        assert not any(item["former"] for item in plan_thread.room(db, _user(LEARNER), goal.goal_uuid, rooms.MAIN)["messages"])
