"""TH-6 Hear when something needs me (v0.12.0): emails about unread messages, a learner's finished steps for their
team, and hand-ins for staff, never showing a message from a room the person can't read. Named after the rules."""

from datetime import datetime, timedelta

import pytest
from sqlmodel import select

from src.db.notifications import NotificationEvent
from src.db.users import User
from src.services.connect import chats, plan_thread, rooms, team_thread
from src.services.email import utils as email_utils
from src.services.notifications import outbox, preferences
from src.tests.test_goal_assignments_admin import COACH, ESSAY, VISIT, _assign, _goal, _goal_step
from src.tests.test_goals import ADMIN, LEARNER, _status, _user
from src.tests.test_plan_thread import PARENT, _team, _uuid
from src.tests.test_your_team import MENTOR, _join, _session, _thread
from src.db.goals import StepStatus


@pytest.fixture
def sent(monkeypatch):
    mail: list[dict] = []
    monkeypatch.setattr(email_utils, "send_email", lambda to, subject, body, idempotency_key=None: mail.append({"to": to, "subject": subject, "body": body}) or {"id": "x"})
    return mail


def _run(db, minutes: float) -> int:
    return outbox.run_due(db.get_bind(), now=datetime.utcnow() + timedelta(minutes=minutes))


def _email(db, user_id: int) -> str:
    return db.get(User, user_id).email


def _to(sent: list[dict], db, user_id: int) -> list[dict]:
    """Thread and update emails to this person (team invitations, CN-50, are left out)."""
    return [mail for mail in sent if mail["to"] == _email(db, user_id) and "invited you onto their team" not in mail["subject"]]


def _plan(db):
    return _goal(db, LEARNER, _assign(db, VISIT, ESSAY, staff=(COACH,))["assignment_uuid"])


def test_cn130_an_unread_message_is_emailed_once_it_settles_several_in_one_email_and_messages_switch_turns_it_off(sent):
    with _session() as db:
        _join(db, PARENT, MENTOR)
        uuid = _thread(db)
        team_thread.post(db, _user(LEARNER), uuid, "Can someone drive me Saturday?", None)
        team_thread.post(db, _user(LEARNER), uuid, "It's for the campus tour.", None)
        assert _run(db, 1) == 0  # waits for it to settle
        assert _run(db, 11) == 2
        mail = _to(sent, db, PARENT)
        # Several messages in one thread go as one line, the newest, with who wrote it and where.
        assert len(mail) == 1 and mail[0]["subject"] == "Lee Arner wrote in Lee Arner’s team"
        assert "It's for the campus tour." in mail[0]["body"].replace("&#x27;", "'") and f"/connect/{uuid}" in mail[0]["body"]
        # Read before it went: no email.
        sent.clear()
        team_thread.post(db, _user(LEARNER), uuid, "Never mind, Mom can.", None)
        chats.mark_read(db, _user(MENTOR), uuid)
        _run(db, 120)
        assert _to(sent, db, MENTOR) == [] and len(_to(sent, db, PARENT)) == 1
        # The Messages switch turns these off.
        sent.clear()
        preferences.save(db, PARENT, {"messages": False})
        team_thread.post(db, _user(LEARNER), uuid, "One more thing", None)
        _run(db, 300)
        assert _to(sent, db, PARENT) == []
        assert "messages" in [stream["key"] for stream in preferences.view(db, PARENT)["streams"]]


def test_cn131_a_team_member_with_access_to_a_plan_hears_when_the_learner_finishes_a_step_with_a_team_updates_switch(sent):
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT, MENTOR)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "view")
        _status(db, LEARNER, goal, {"step_uuid": _goal_step(db, goal, "visit").step_uuid}, StepStatus.COMPLETED)
        _run(db, 6)
        mail = _to(sent, db, PARENT)
        assert len(mail) == 1 and mail[0]["subject"] == "Lee Arner finished Visit a campus" and f"/plans/{goal.goal_uuid}" in mail[0]["body"]
        # The mentor, on the team but not given this plan, hears nothing.
        assert _to(sent, db, MENTOR) == []
        assert "team_updates" in [stream["key"] for stream in preferences.view(db, PARENT)["streams"]]


def test_cn131_a_plan_taken_off_a_team_member_before_the_email_goes_sends_nothing(sent):
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "view")
        _status(db, LEARNER, goal, {"step_uuid": _goal_step(db, goal, "visit").step_uuid}, StepStatus.COMPLETED)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "off")
        _run(db, 60)
        assert _to(sent, db, PARENT) == []


def test_cn132_staff_get_an_email_for_every_hand_in_waiting_for_their_review(sent):
    from src.tests.test_goal_review import RESUME, _assigned, _submit_resume
    from src.tests.test_goals import OTHER, _session as _goal_session

    with _goal_session() as db:
        _assigned(db, RESUME)
        _run(db, 2)
        sent.clear()
        _submit_resume(db, LEARNER)
        _submit_resume(db, OTHER)
        _run(db, 3)
        # One email to the reviewer, listing both hand-ins.
        assert [mail["subject"] for mail in sent if mail["to"] == "t@example.com"] == ["2 hand-ins waiting for your review"]


def test_cn133_no_email_shows_a_message_from_a_room_the_person_cant_read(sent):
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        uuid = _uuid(db, goal)
        chats.send(db, _user(LEARNER), uuid, "Secret for my mom", room=rooms.TEAM)
        chats.send(db, _user(COACH), uuid, "Staff note about Lee", room=rooms.STAFF)
        _run(db, 11)
        everything = " ".join(mail["body"] for mail in sent)
        # The coach and admin never get the My team message; the parent and learner never get the staff note.
        assert "Secret for my mom" not in " ".join(mail["body"] for mail in _to(sent, db, COACH) + _to(sent, db, ADMIN))
        assert "Staff note about Lee" not in " ".join(mail["body"] for mail in _to(sent, db, PARENT) + _to(sent, db, LEARNER))
        assert "Secret for my mom" in " ".join(mail["body"] for mail in _to(sent, db, PARENT)) and "Staff note about Lee" in everything


def test_cn133_a_team_topic_message_is_never_emailed_to_a_member_left_out_of_the_topic(sent):
    with _session() as db:
        _join(db, PARENT, MENTOR)
        uuid = _thread(db)
        topic = team_thread.start_topic(db, _user(LEARNER), uuid, "Birthday surprise", ["user_7"])
        team_thread.post(db, _user(LEARNER), uuid, "Party for Coach Dee on Friday", topic["topic_uuid"])
        _run(db, 11)
        assert _to(sent, db, MENTOR) == []
        assert "Party for Coach Dee" in " ".join(mail["body"] for mail in _to(sent, db, PARENT))
        # Nothing queued for the mentor was ever sent: it was dropped as no longer theirs to read.
        rows = db.exec(select(NotificationEvent).where(NotificationEvent.kind == "message_unread", NotificationEvent.recipient_user_id == MENTOR)).all()
        assert all(row.status != "sent" for row in rows)
