"""DEV-340 (v0.13.0, from feedback): a learner's group thread is the group's, never another learner's. Named after what each fix proves."""

from src.services.connect import chats
from src.tests.test_cohort_chat import PRINCIPAL, _chat, _session
from src.tests.test_goal_assignments_admin import COACH, ESSAY, VISIT, _assign
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _user


def _group(db) -> tuple[str, str]:
    uuid = _assign(db, VISIT, ESSAY, staff=(COACH,))["assignment_uuid"]
    return uuid, _chat(db, COACH, uuid, "group")["conversation_uuid"]


def _people(chat: dict) -> set[int]:
    return {person["id"] for person in chat["people"]}


def test_dev340_a_learner_opening_the_group_thread_never_gets_another_learner_as_who_it_is_with():
    with _session() as db:
        _, chat_uuid = _group(db)
        chats.send(db, _user(COACH), chat_uuid, "Welcome to the unit")
        opened = chats.get_chat(db, _user(LEARNER), chat_uuid)
        listed = next(item for item in chats.list_chats(db, _user(LEARNER))["chats"] if item["conversation_uuid"] == chat_uuid)
        for chat in (opened, listed):
            # The other learner, their name and handle, are not handed to a learner; the thread is the group's.
            assert OTHER not in _people(chat)
            assert _people(chat) <= {COACH, ADMIN, PRINCIPAL}
            assert chat["kind"] == "cohort" and "·" in chat["title"]


def test_dev340_staff_still_see_everyone_in_the_group_thread():
    with _session() as db:
        _, chat_uuid = _group(db)
        assert {LEARNER, OTHER} <= _people(chats.get_chat(db, _user(COACH), chat_uuid))
