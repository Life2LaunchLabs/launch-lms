"""C-1 Move existing chats into the new threads (v0.12.0): nothing is lost, each message lands where its kind of
chat goes now, and no one gains a message they couldn't read before (CN-05)."""

from sqlmodel import select

from src.db.conversations import Conversation, ConversationMember, ConversationMessage
from src.db.school import UserGroupStaff
from src.services.connect import chats, move_chats, plan_thread, rooms, team_thread, topics, workspace
from src.services.school import chats as school_chats
from src.tests.test_goal_assignments_admin import COACH, ESSAY, _assign, _goal
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _user
from src.tests.test_plan_thread import PARENT, _session, _team

OLD = "2020-01-01T10:00:00+00:00"


def _old_message(db, conversation, sender: int, body: str, goal=None, staff_only: bool = False) -> ConversationMessage:
    refs = [{"kind": "plan", "goal_uuid": goal.goal_uuid}] if goal else None
    message = chats.post(db, conversation, sender, body, refs=refs, staff_only=staff_only)
    if goal:
        workspace.attach(db, message, [(int(goal.id), None)])
    message.creation_date = message.update_date = OLD
    db.add(message)
    db.commit()
    return message


def _bodies(db, user_id: int, goal, room: str) -> list[str]:
    return [item["body"] for item in plan_thread.room(db, _user(user_id), goal.goal_uuid, room)["messages"] if item.get("kind") == "text"]


def _in(db, conversation_id: int) -> list[str]:
    return list(db.exec(select(ConversationMessage.body).where(ConversationMessage.conversation_id == conversation_id)).all())


def test_c1_a_learners_chat_with_the_organization_splits_into_plan_threads_and_the_inbox():
    with _session() as db:
        goal = _goal(db, LEARNER, _assign(db, ESSAY, staff=(COACH,))["assignment_uuid"])
        inbox = school_chats.school_chat(db, 1, LEARNER)
        _old_message(db, inbox, LEARNER, "Can I swap the essay topic?", goal)
        _old_message(db, inbox, ADMIN, "Lee is struggling with this one", goal, staff_only=True)
        _old_message(db, inbox, LEARNER, "When is the office open?")
        before = len(db.exec(select(ConversationMessage)).all())
        # Dry run first: counts per destination, and nothing moves.
        counts = move_chats.run(db)
        assert counts["plan_thread_main"] == 1 and counts["plan_thread_staff_notes"] == 1 and counts["inbox_earlier_messages"] == 1
        assert sorted(_in(db, int(inbox.id))) == sorted(["Can I swap the essay topic?", "Lee is struggling with this one", "When is the office open?"])
        assert move_chats.run(db, apply=True) == counts
        db.commit()
        assert len(db.exec(select(ConversationMessage)).all()) == before  # nothing lost
        assert _in(db, int(inbox.id)) == ["When is the office open?"]
        assert "Can I swap the essay topic?" in _bodies(db, LEARNER, goal, rooms.MAIN)
        assert "Lee is struggling with this one" in _bodies(db, ADMIN, goal, rooms.STAFF)
        assert "Lee is struggling with this one" not in _bodies(db, LEARNER, goal, rooms.MAIN)
        # Running it again moves nothing more.
        assert move_chats.run(db, apply=True).get("plan_thread_main", 0) == 0


def test_c1_cn05_no_one_gains_a_moved_message_they_couldnt_read_before():
    with _session() as db:
        goal = _goal(db, LEARNER, _assign(db, ESSAY, staff=(COACH,))["assignment_uuid"])
        inbox = school_chats.school_chat(db, 1, LEARNER)
        _old_message(db, inbox, LEARNER, "Old question about the essay", goal)
        # The coach joined the old chat after the message was sent, so they don't read it in the plan thread either.
        move_chats.run(db, apply=True)
        db.commit()
        assert "Old question about the essay" not in _bodies(db, COACH, goal, rooms.MAIN)
        assert "Old question about the essay" in _bodies(db, LEARNER, goal, rooms.MAIN)


def test_c1_cn05_someone_who_read_the_old_chat_still_reads_its_moved_messages():
    with _session() as db:
        goal = _goal(db, LEARNER, _assign(db, ESSAY, staff=(COACH,))["assignment_uuid"])
        inbox = school_chats.school_chat(db, 1, LEARNER)
        member = db.exec(select(ConversationMember).where(ConversationMember.conversation_id == inbox.id, ConversationMember.user_id == COACH)).one()
        member.creation_date = "2019-06-01T00:00:00+00:00"  # In the old chat since before the message was sent.
        db.add(member)
        db.commit()
        _old_message(db, inbox, LEARNER, "Old question about the essay", goal)
        move_chats.run(db, apply=True)
        db.commit()
        assert "Old question about the essay" in _bodies(db, COACH, goal, rooms.MAIN)


def test_c1_a_learner_and_team_members_direct_chat_becomes_a_your_team_topic_for_that_member():
    with _session() as db:
        _team(db, PARENT, OTHER)
        direct = chats.ensure_direct(db, LEARNER, PARENT)
        _old_message(db, direct, PARENT, "Proud of you!")
        assert move_chats.run(db)["team_thread_topic"] == 1
        move_chats.run(db, apply=True)
        db.commit()
        assert db.get(Conversation, direct.id) is None
        thread = team_thread.thread_for(db, LEARNER)
        assert _in(db, int(thread.id)) == ["Proud of you!"]
        for reader, sees in ((LEARNER, True), (PARENT, True), (OTHER, False)):
            query = team_thread.narrow(select(ConversationMessage.body).where(ConversationMessage.conversation_id == thread.id), db, thread, reader)
            assert (db.exec(query).all() == ["Proud of you!"]) is sees


def test_c1_a_staff_and_learner_direct_chat_becomes_an_earlier_messages_inbox_topic_for_the_two_of_them():
    with _session() as db:
        db.add(UserGroupStaff(org_id=1, usergroup_id=1, user_id=COACH, creation_date=NOW, update_date=NOW))
        db.add(UserGroupStaff(org_id=1, usergroup_id=1, user_id=ADMIN, creation_date=NOW, update_date=NOW))
        db.commit()
        direct = chats.ensure_direct(db, COACH, LEARNER)
        _old_message(db, direct, COACH, "Let's meet Tuesday")
        assert move_chats.run(db)["inbox_topic"] == 1
        move_chats.run(db, apply=True)
        db.commit()
        inbox = school_chats.school_chat(db, 1, LEARNER)
        db.commit()
        for reader in (LEARNER, COACH):
            listed = topics.inbox(db, _user(reader), inbox.conversation_uuid)["topics"]
            assert [row["title"] for row in listed] == ["Earlier messages"]
            shown = topics.topic(db, _user(reader), inbox.conversation_uuid, listed[0]["topic_uuid"])
            assert [item["body"] for item in shown["messages"]] == ["Let's meet Tuesday"]
        # Another staff member who answers the inbox never gains it.
        assert topics.inbox(db, _user(ADMIN), inbox.conversation_uuid)["topics"] == []


def test_c1_a_group_assignments_chat_already_is_its_group_thread():
    with _session() as db:
        _assign(db, ESSAY, staff=(COACH,))
        counts = move_chats.run(db)
        assert set(counts) <= {"group_thread", "group_thread_staff_only", "plan_thread_main", "plan_thread_staff_notes", "inbox_earlier_messages", "inbox_staff_only"}
