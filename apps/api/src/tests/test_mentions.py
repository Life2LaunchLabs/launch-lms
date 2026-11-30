"""TH-11 Mention someone in the room I'm writing in (v0.12.0): who @ offers, who a mention can name and reach, and
telling the person mentioned. Named after the Connect rules they prove; CN-121 and CN-122 are safety rules, so each
has tests that try the forbidden thing as the wrong person and get nothing."""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.goal_sharing import PlanInvitation
from src.db.notifications import NotificationEvent
from src.services.connect import chats, group_thread, mentions, notify, plan_thread, rooms
from src.tests.test_cohort_chat import _session as _group_session
from src.tests.test_goal_assignments_admin import COACH
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _user
from src.tests.test_group_thread import _group
from src.tests.test_plan_thread import PARENT, _plan, _session, _team, _uuid


def _thread(db):
    """A learner's plan from their organization: the coach and admin on it, and their parent on My team."""
    goal = _plan(db)
    _team(db, PARENT)
    plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
    return goal, _uuid(db, goal)


def _offered(db, user_id: int, uuid: str, room: str | None = None) -> set[int]:
    return {person["id"] for person in mentions.offered(db, _user(user_id), uuid, room)}


def _told(db, user_id: int) -> list[NotificationEvent]:
    return db.exec(select(NotificationEvent).where(NotificationEvent.kind == mentions.MENTIONED, NotificationEvent.recipient_user_id == user_id)).all()


def _mention(db, sender: int, uuid: str, target: int, room: str | None = None, text: str = "can you look at this?") -> dict:
    return chats.send(db, _user(sender), uuid, f"<user:user_{target}> {text}", room=room)


def _names(sent: dict) -> list[str]:
    return [ref["user_uuid"] for ref in sent["refs"] if ref["kind"] == "user"]


# CN-120


def test_cn120_typing_at_in_a_room_offers_the_people_who_read_that_room_and_only_them():
    with _session() as db:
        goal, uuid = _thread(db)
        assert _offered(db, LEARNER, uuid, rooms.MAIN) == {ADMIN, COACH}
        assert _offered(db, LEARNER, uuid, rooms.TEAM) == {PARENT}
        assert _offered(db, COACH, uuid, rooms.STAFF) == {ADMIN}
        assert _offered(db, PARENT, uuid, rooms.TEAM) == {LEARNER}
        # Choosing one mentions them in the message.
        sent = _mention(db, LEARNER, uuid, COACH, rooms.MAIN)
        assert _names(sent) == ["user_5"] and sent["body"].startswith("<user:user_5>")
        assert [(item["user"]["id"], item["status"]) for item in sent["mentions"]] == [(COACH, "notified")]


def test_cn120_nobody_is_offered_a_room_they_cant_write_in():
    with _session() as db:
        _, uuid = _thread(db)
        for user_id, room in ((PARENT, rooms.MAIN), (COACH, rooms.TEAM), (LEARNER, rooms.STAFF)):
            with pytest.raises(HTTPException) as refused:
                _offered(db, user_id, uuid, room)
            assert refused.value.status_code == 403


def test_cn120_in_a_group_thread_with_replies_to_staff_a_learner_is_offered_the_staff_who_read_their_reply():
    with _group_session() as db:
        _, chat_uuid = _group(db)
        # Replies go to staff by default (CN-92): the staff read the learner's reply, so @ offers them, and no learner.
        offered = _offered(db, LEARNER, chat_uuid)
        assert COACH in offered and OTHER not in offered and LEARNER not in offered
        assert _offered(db, LEARNER, chat_uuid, "all") == offered


# CN-121 ⚠


def test_cn121_a_my_team_member_mentioned_from_the_main_thread_is_never_named_or_told():
    with _session() as db:
        _, uuid = _thread(db)
        for sender in (LEARNER, COACH):
            sent = _mention(db, sender, uuid, PARENT, rooms.MAIN, f"note from {sender}")
            assert _names(sent) == [] and "user_7" not in sent["body"] and sent["body"] == f"note from {sender}"
            assert sent["mentions"] == []
        assert _told(db, PARENT) == []
        assert PARENT not in _offered(db, LEARNER, uuid, rooms.MAIN) | _offered(db, COACH, uuid, rooms.MAIN)


def test_cn121_a_learner_mentioned_from_staff_notes_is_never_named_or_told():
    with _session() as db:
        _, uuid = _thread(db)
        sent = _mention(db, COACH, uuid, LEARNER, rooms.STAFF, "is she on track?")
        assert _names(sent) == [] and "user_2" not in sent["body"] and sent["mentions"] == []
        assert _told(db, LEARNER) == []
        assert LEARNER not in _offered(db, COACH, uuid, rooms.STAFF)


def test_cn121_staff_mentioned_from_my_team_are_never_named_or_told():
    with _session() as db:
        _, uuid = _thread(db)
        for sender in (LEARNER, PARENT):
            sent = _mention(db, sender, uuid, COACH, rooms.TEAM, "should we ask?")
            assert _names(sent) == [] and "user_5" not in sent["body"] and sent["mentions"] == []
        assert _told(db, COACH) == []


def test_cn121_mentioning_someone_with_no_room_never_invites_or_tells_them():
    with _session() as db:
        _, uuid = _thread(db)
        sent = _mention(db, LEARNER, uuid, OTHER, rooms.MAIN)
        assert _names(sent) == [] and sent["mentions"] == []
        # Before TH-11 a mention invited them onto the plan: now nothing reaches them at all.
        assert db.exec(select(PlanInvitation)).all() == []
        assert _told(db, OTHER) == []


def test_cn121_a_mention_alone_of_someone_who_cant_read_the_room_sends_nothing():
    with _session() as db:
        _, uuid = _thread(db)
        with pytest.raises(HTTPException) as refused:
            chats.send(db, _user(COACH), uuid, "<user:user_2>", room=rooms.STAFF)
        assert refused.value.status_code == 422
        assert _told(db, LEARNER) == []


def test_cn121_in_a_group_thread_a_reply_to_staff_never_names_another_learner():
    with _group_session() as db:
        _, chat_uuid = _group(db)
        # A staff post to the group: every learner reads it, so staff can mention one.
        assert _names(_mention(db, COACH, chat_uuid, OTHER, text="look at this")) == ["user_3"]
        told = len(_told(db, OTHER))
        # Replies go to staff only by default: the other learner can't read this one, so it never names or reaches them.
        reply = _mention(db, LEARNER, chat_uuid, OTHER, text="same question as them")
        assert _names(reply) == [] and "user_3" not in reply["body"] and len(_told(db, OTHER)) == told


# CN-122 ⚠


def test_cn122_a_learner_never_mentions_another_learner_even_where_everyone_sees_replies():
    with _group_session() as db:
        uuid, chat_uuid = _group(db)
        group_thread.set_replies(db, _user(COACH), 1, uuid, "everyone")
        # The other learner reads this reply, but is still never offered, named or told.
        assert OTHER not in _offered(db, LEARNER, chat_uuid) and COACH in _offered(db, LEARNER, chat_uuid)
        sent = _mention(db, LEARNER, chat_uuid, OTHER, text="want to carpool?")
        assert _names(sent) == [] and "user_3" not in sent["body"] and sent["mentions"] == []
        assert _told(db, OTHER) == []
        # Staff they can mention.
        assert _names(_mention(db, LEARNER, chat_uuid, COACH, text="is the bus booked?")) == ["user_5"]


def test_cn122_a_learner_mentions_their_own_team_in_a_room_they_share():
    with _session() as db:
        _, uuid = _thread(db)
        assert _names(_mention(db, LEARNER, uuid, PARENT, rooms.TEAM)) == ["user_7"]
        assert len(_told(db, PARENT)) == 1


# CN-123


def test_cn123_the_person_mentioned_is_told_and_the_link_opens_that_message_in_its_room():
    with _session() as db:
        _, uuid = _thread(db)
        sent = _mention(db, COACH, uuid, LEARNER, rooms.MAIN, "great work on the essay")
        [event] = _told(db, LEARNER)
        assert event.data == {"conversation_uuid": uuid, "message_uuid": sent["message_uuid"]}
        assert notify.still_mentioned(db, event)
        line, path, label, subject = notify.render_mention(db, event)
        assert path == f"/connect/{uuid}?message={sent['message_uuid']}" and label == "See the message"
        assert "mentioned you" in subject and "great work on the essay" in line and "<user:" not in line
        # Not told twice: the plain unread-message email leaves this one to the mention.
        unread = db.exec(select(NotificationEvent).where(NotificationEvent.kind == "message_unread", NotificationEvent.recipient_user_id == LEARNER)).all()
        assert unread and not any(notify.still_unread(db, item) for item in unread if item.data["message_uuid"] == sent["message_uuid"])


def test_cn123_a_mention_in_staff_notes_links_to_the_staff_notes_room():
    with _session() as db:
        _, uuid = _thread(db)
        sent = _mention(db, COACH, uuid, ADMIN, rooms.STAFF, "can you check her credits?")
        [event] = _told(db, ADMIN)
        assert notify.render_mention(db, event)[1] == f"/connect/{uuid}?message={sent['message_uuid']}&room=staff"


def test_cn123_someone_who_loses_the_room_before_the_email_goes_is_not_told():
    with _session() as db:
        goal, uuid = _thread(db)
        _mention(db, LEARNER, uuid, PARENT, rooms.TEAM)
        [event] = _told(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "off")
        assert not notify.still_mentioned(db, event)
