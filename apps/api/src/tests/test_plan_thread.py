"""TH-7 plan thread (v0.12.0): its rooms and who reads each, steps as subthreads, Share to Main thread, a team
member's access to one plan, and adding a helper to the Main thread. Named after the Connect rules they prove."""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.conversations import ConversationMessage
from src.db.goals import StepStatus
from src.db.portfolio import Portfolio
from src.db.portfolio_people import PortfolioPerson
from src.db.users import User
from src.services.connect import chats, plan_thread, rooms, workspace
from src.services.school import threads
from src.tests.test_goal_assignments_admin import COACH, ESSAY, VISIT, _assign, _goal, _goal_step, _session as _staff_session
from src.tests.test_goals import ADMIN, LEARNER, NOW, _status, _user

PARENT = 7


def _session():
    db = _staff_session()
    db.add(User(id=PARENT, user_uuid="user_7", username="parent", email="parent@example.com", first_name="Pat", last_name="Parent", creation_date=NOW, update_date=NOW))
    db.add(Portfolio(id=1, portfolio_uuid="portfolio_1", user_id=LEARNER))
    db.commit()
    return db


def _team(db, *user_ids: int) -> None:
    """People the learner invited onto their team, who accepted (CN-50, CN-51)."""
    for user_id in user_ids:
        db.add(PortfolioPerson(portfolio_id=1, user_id=user_id, role="viewer", creation_date=NOW, update_date=NOW))
    db.commit()


def _plan(db):
    uuid = _assign(db, VISIT, ESSAY, staff=(COACH,))["assignment_uuid"]
    return _goal(db, LEARNER, uuid)


def _uuid(db, goal) -> str:
    return workspace.chat_for_goal(db, goal).conversation_uuid


def _bodies(db, user_id: int, uuid: str) -> list[str]:
    return [item["body"] for item in chats.get_chat(db, _user(user_id), uuid)["messages"]]


def _denied(call, *args, **kwargs) -> int:
    with pytest.raises(HTTPException) as error:
        call(*args, **kwargs)
    return error.value.status_code


def _rooms(db, user_id: int, goal) -> list[str]:
    return [item["key"] for item in plan_thread.thread(db, _user(user_id), goal.goal_uuid)["rooms"]]


def test_cn32_a_plan_thread_has_a_main_thread_and_my_team_with_the_right_readers():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        assert _rooms(db, LEARNER, goal) == [rooms.MAIN, rooms.TEAM]
        assert _rooms(db, COACH, goal) == [rooms.MAIN, rooms.STAFF]
        assert _rooms(db, PARENT, goal) == [rooms.TEAM]
        # Each opens on the room their messages go to: the Main thread on an organization's plan, My team for the team.
        assert [plan_thread.thread(db, _user(person), goal.goal_uuid)["default_room"] for person in (LEARNER, COACH, PARENT)] == [rooms.MAIN, rooms.MAIN, rooms.TEAM]
        people = {item["key"]: {person["id"] for person in item["people"]} for item in plan_thread.thread(db, _user(LEARNER), goal.goal_uuid)["rooms"]}
        assert people[rooms.MAIN] == {LEARNER, ADMIN, COACH}  # the admin who assigned it is staff on it and people[rooms.TEAM] == {LEARNER, PARENT}
        # Someone with no room gets nothing at all.
        assert _denied(plan_thread.thread, db, _user(3), goal.goal_uuid) == 404


def test_cn32_each_message_reaches_only_its_rooms_readers():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        uuid = _uuid(db, goal)
        chats.send(db, _user(LEARNER), uuid, "For my teacher", room=rooms.MAIN)
        chats.send(db, _user(LEARNER), uuid, "For my mom", room=rooms.TEAM)
        assert "For my mom" not in _bodies(db, COACH, uuid) and "For my teacher" in _bodies(db, COACH, uuid)
        assert "For my teacher" not in _bodies(db, PARENT, uuid) and "For my mom" in _bodies(db, PARENT, uuid)
        assert {"For my teacher", "For my mom"} <= set(_bodies(db, LEARNER, uuid))
        # Nobody writes in a room they can't read.
        assert _denied(chats.send, db, _user(PARENT), uuid, "Hi", room=rooms.MAIN) == 403
        assert _denied(chats.send, db, _user(COACH), uuid, "Hi", room=rooms.TEAM) == 403


def test_cn33_staff_never_see_my_team_even_when_the_learner_put_them_on_their_team():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT, COACH)
        assert _denied(plan_thread.set_team_access, db, _user(LEARNER), goal.goal_uuid, "user_5", "comment") == 422
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        uuid = _uuid(db, goal)
        essay = _goal_step(db, goal, "essay").step_uuid
        chats.send(db, _user(LEARNER), uuid, "Secret plan for the essay", {"goal_uuid": goal.goal_uuid, "step_uuid": essay}, room=rooms.TEAM)
        for staff in (COACH, ADMIN):
            assert "Secret plan for the essay" not in _bodies(db, staff, uuid)
            # Not its messages, counts or previews: the room isn't there, and step counts leave it out.
            assert rooms.TEAM not in _rooms(db, staff, goal)
            assert _denied(plan_thread.room, db, _user(staff), goal.goal_uuid, rooms.TEAM) == 404
            header = plan_thread.thread(db, _user(staff), goal.goal_uuid)
            assert all(rooms.TEAM not in step["rooms"] for step in header["steps"])
            assert next(step for step in header["steps"] if step["step_uuid"] == essay)["unread"] == 0
            assert all(item["count"] == 0 for item in workspace.topic(db, goal, {}, 0)["steps"])
            listed = next(chat for chat in chats.list_chats(db, _user(staff))["chats"] if chat["conversation_uuid"] == uuid) if staff == COACH else None
            assert not listed or (listed["last_message"] or {}).get("body") != "Secret plan for the essay"
        assert next(step for step in threads.plan_steps(db, goal, workspace.chat_for_goal(db, goal), COACH) if step["step_uuid"] == essay)["updates"] == 0


def test_cn112_the_learner_and_their_team_never_see_staff_notes():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        uuid = _uuid(db, goal)
        essay = _goal_step(db, goal, "essay").step_uuid
        chats.send(db, _user(COACH), uuid, "Watch Lee's essay", {"goal_uuid": goal.goal_uuid, "step_uuid": essay}, room=rooms.STAFF)
        assert "Watch Lee's essay" in _bodies(db, ADMIN, uuid)
        for person in (LEARNER, PARENT):
            assert "Watch Lee's essay" not in _bodies(db, person, uuid)
            assert rooms.STAFF not in _rooms(db, person, goal)
            assert _denied(plan_thread.room, db, _user(person), goal.goal_uuid, rooms.STAFF) == 404
            assert next(step for step in plan_thread.thread(db, _user(person), goal.goal_uuid)["steps"] if step["step_uuid"] == essay)["unread"] == 0
        assert _denied(chats.send, db, _user(LEARNER), uuid, "Let me in", room=rooms.STAFF) == 403


def test_cn05_access_given_later_never_shows_earlier_my_team_messages():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "view")
        uuid = _uuid(db, goal)
        chats.send(db, _user(LEARNER), uuid, "Before you could read this", room=rooms.TEAM)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "off")
        # Stamped a moment later than the message, as a real second visit would be.
        message = db.exec(select(ConversationMessage).where(ConversationMessage.body == "Before you could read this")).one()
        message.creation_date = "2000-01-01T00:00:00+00:00"
        db.add(message)
        db.commit()
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        chats.send(db, _user(LEARNER), uuid, "Now you can", room=rooms.TEAM)
        assert _bodies(db, PARENT, uuid) == ["Now you can"]


def test_cn54_turning_a_team_members_access_off_takes_effect_at_once():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        uuid = _uuid(db, goal)
        chats.send(db, _user(LEARNER), uuid, "Thanks mom", room=rooms.TEAM)
        assert _bodies(db, PARENT, uuid) == ["Thanks mom"]
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "off")
        assert _denied(chats.get_chat, db, _user(PARENT), uuid) == 404
        assert _denied(plan_thread.room, db, _user(PARENT), goal.goal_uuid, rooms.TEAM) == 404
        assert _denied(chats.send, db, _user(PARENT), uuid, "Still here?") == 404
        # Only the learner decides, and only for people on their team.
        assert _denied(plan_thread.set_team_access, db, _user(COACH), goal.goal_uuid, "user_7", "comment") == 403
        assert _denied(plan_thread.set_team_access, db, _user(LEARNER), goal.goal_uuid, "user_6", "comment") == 422


def test_cn40_only_the_learner_shares_a_my_team_message_to_the_main_thread_after_confirming():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        uuid = _uuid(db, goal)
        tip = chats.send(db, _user(PARENT), uuid, "Ask about the honors essay", room=rooms.TEAM)
        with pytest.raises(HTTPException) as asked:
            plan_thread.share_to_main(db, _user(LEARNER), goal.goal_uuid, tip["message_uuid"], confirm=False)
        assert asked.value.status_code == 409 and {person["id"] for person in asked.value.detail["readers"]} == {LEARNER, ADMIN, COACH}
        assert _denied(plan_thread.share_to_main, db, _user(PARENT), goal.goal_uuid, tip["message_uuid"], confirm=True) == 403
        assert _denied(plan_thread.share_to_main, db, _user(COACH), goal.goal_uuid, tip["message_uuid"], confirm=True) == 403
        shared = plan_thread.share_to_main(db, _user(LEARNER), goal.goal_uuid, tip["message_uuid"], confirm=True)
        assert shared["room"] == rooms.MAIN and shared["card"]["type"] == plan_thread.SHARED and shared["card"]["sender"]["id"] == PARENT
        assert "Ask about the honors essay" in _bodies(db, COACH, uuid)
        # The original stays in My team.
        team = plan_thread.room(db, _user(LEARNER), goal.goal_uuid, rooms.TEAM)["messages"]
        assert [item["message_uuid"] for item in team] == [tip["message_uuid"]]


def test_cn42_a_helper_joins_the_main_thread_only_after_accepting_then_staff_approving():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        uuid = _uuid(db, goal)
        assert _denied(plan_thread.ask_for_main, db, _user(LEARNER), goal.goal_uuid, "user_7") == 422  # give them the plan first
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        assert _denied(plan_thread.ask_for_main, db, _user(PARENT), goal.goal_uuid, "user_7") == 403
        request = plan_thread.ask_for_main(db, _user(LEARNER), goal.goal_uuid, "user_7")["request_uuid"]
        # The request shows only in the Main thread: staff and the learner see it, the helper answers from their own view.
        card = next(item for item in chats.get_chat(db, _user(COACH), uuid)["messages"] if (item.get("card") or {}).get("type") == plan_thread.MAIN_REQUEST)
        assert card["room"] == rooms.MAIN
        assert plan_thread.thread(db, _user(PARENT), goal.goal_uuid)["main_request"]["request_uuid"] == request
        assert _denied(plan_thread.decide_main, db, _user(COACH), goal.goal_uuid, request, True) == 409  # the helper answers first
        assert _denied(plan_thread.answer_main, db, _user(COACH), goal.goal_uuid, request, True) == 404
        plan_thread.answer_main(db, _user(PARENT), goal.goal_uuid, request, True)
        assert rooms.MAIN not in _rooms(db, PARENT, goal)
        # Only staff on the plan approve: not the learner, not the helper.
        assert _denied(plan_thread.decide_main, db, _user(LEARNER), goal.goal_uuid, request, True) == 403
        assert _denied(plan_thread.decide_main, db, _user(PARENT), goal.goal_uuid, request, True) == 403
        assert plan_thread.decide_main(db, _user(COACH), goal.goal_uuid, request, True)["status"] == "approved"
        assert _rooms(db, PARENT, goal) == [rooms.MAIN, rooms.TEAM]
        card = next(item for item in chats.get_chat(db, _user(LEARNER), uuid)["messages"] if (item.get("card") or {}).get("type") == plan_thread.MAIN_REQUEST)
        assert card["card"]["status"] == "approved"


def test_cn42_staff_turning_a_helper_down_keeps_them_out_of_the_main_thread():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        request = plan_thread.ask_for_main(db, _user(LEARNER), goal.goal_uuid, "user_7")["request_uuid"]
        plan_thread.answer_main(db, _user(PARENT), goal.goal_uuid, request, True)
        plan_thread.decide_main(db, _user(COACH), goal.goal_uuid, request, False)
        assert _rooms(db, PARENT, goal) == [rooms.TEAM]


def test_cn38_progress_posts_in_the_main_thread_on_the_step():
    with _session() as db:
        goal = _plan(db)
        uuid = _uuid(db, goal)
        visit = _goal_step(db, goal, "visit").step_uuid
        _status(db, LEARNER, goal, {"step_uuid": visit}, StepStatus.COMPLETED)
        on_step = plan_thread.room(db, _user(COACH), goal.goal_uuid, rooms.MAIN, step_uuid=visit)["messages"]
        assert [(item["room"], item["card"]["type"]) for item in on_step] == [(rooms.MAIN, workspace.PROGRESS)]
        assert chats.get_chat(db, _user(LEARNER), uuid)["messages"][-1]["room"] == rooms.MAIN


def test_cn35_a_steps_messages_show_as_one_item_that_opens_to_the_step():
    with _session() as db:
        goal = _plan(db)
        uuid = _uuid(db, goal)
        essay = _goal_step(db, goal, "essay").step_uuid
        chats.send(db, _user(LEARNER), uuid, "Hello everyone")
        chats.send(db, _user(LEARNER), uuid, "One page?", {"goal_uuid": goal.goal_uuid, "step_uuid": essay})
        chats.send(db, _user(COACH), uuid, "Yes, one page", {"goal_uuid": goal.goal_uuid, "step_uuid": essay})
        feed = plan_thread.room(db, _user(LEARNER), goal.goal_uuid, rooms.MAIN)
        assert "Hello everyone" in [item["body"] for item in feed["messages"]]
        assert "One page?" not in [item["body"] for item in feed["messages"]]
        item = next(entry for entry in feed["step_items"] if entry["step_uuid"] == essay)
        assert (item["title"], item["count"], item["unread"], item["latest"]["body"]) == ("Essay", 2, 1, "Yes, one page")
        opened = plan_thread.room(db, _user(LEARNER), goal.goal_uuid, rooms.MAIN, step_uuid=essay)
        assert [entry["body"] for entry in opened["messages"]] == ["One page?", "Yes, one page"] and opened["step_items"] == []


def _together(db, goal):
    """Lee finishes the visit and turns in the essay at once: one progress update for both steps."""
    visit = _goal_step(db, goal, "visit").step_uuid
    essay = _goal_step(db, goal, "essay").step_uuid
    from src.db.goals import StepSubmission
    from src.services.goals import goals

    goals.save_submission(db, _user(LEARNER), goal.goal_uuid, essay, StepSubmission(submission={"text": "Draft"}))
    _status(db, LEARNER, goal, {"step_uuid": visit}, StepStatus.COMPLETED)
    _status(db, LEARNER, goal, {"step_uuid": essay}, StepStatus.COMPLETED)
    return visit, essay


def test_cn35_steps_updated_together_each_show_once_with_what_happened_to_them():
    with _session() as db:
        goal = _plan(db)
        visit, essay = _together(db, goal)
        feed = plan_thread.room(db, _user(COACH), goal.goal_uuid, rooms.MAIN)
        items = {item["step_uuid"]: item for item in feed["step_items"]}
        assert set(items) == {visit, essay}
        # One person, one action, the same moment: both items point at the same update, so the web gathers them into one item.
        assert items[visit]["latest"]["message_uuid"] == items[essay]["latest"]["message_uuid"]
        assert (items[visit]["event"]["event"], items[essay]["event"]["event"]) == ("finished", "turned_in")
        # The update isn't also shown loose in the feed.
        assert all((message.get("card") or {}).get("type") != workspace.PROGRESS or not message["card"].get("events") for message in feed["messages"])


def test_cn43_narrowed_to_a_step_the_room_shows_only_that_steps_updates():
    with _session() as db:
        goal = _plan(db)
        visit, essay = _together(db, goal)
        uuid = _uuid(db, goal)
        chats.send(db, _user(LEARNER), uuid, "Is one page enough?", {"goal_uuid": goal.goal_uuid, "step_uuid": essay})
        opened = plan_thread.room(db, _user(COACH), goal.goal_uuid, rooms.MAIN, step_uuid=essay)
        cards = [item for item in opened["messages"] if item["kind"] == "card"]
        assert [event["step_uuid"] for item in cards for event in item["card"]["events"]] == [essay]
        assert cards[0]["body"] == "Turned in Essay" and "Visit a campus" not in cards[0]["body"]
        assert all(ref.get("step_uuid") in (None, essay) for item in cards for ref in item["refs"])
        assert [item["body"] for item in opened["messages"] if item["kind"] != "card"] == ["Is one page enough?"]
        # And the other way round: the visit's view never shows the essay.
        other = plan_thread.room(db, _user(LEARNER), goal.goal_uuid, rooms.MAIN, step_uuid=visit)
        assert [event["step_uuid"] for item in other["messages"] for event in (item.get("card") or {}).get("events", [])] == [visit]


def test_cn38_a_note_given_with_a_review_travels_on_the_steps_update():
    with _session() as db:
        goal = _plan(db)
        _, essay = _together(db, goal)
        from src.services.goals import review

        review.decide(db, _user(ADMIN), 1, essay, "confirm", "Strong plan. Get Ms. Lee to sign off.")
        opened = plan_thread.room(db, _user(LEARNER), goal.goal_uuid, rooms.MAIN, step_uuid=essay)
        events = [(item["sender"]["id"], event["event"], event.get("note")) for item in opened["messages"] if item["kind"] == "card" for event in item["card"]["events"]]
        assert events[-1] == (ADMIN, "approved", "Strong plan. Get Ms. Lee to sign off.")
        item = next(entry for entry in plan_thread.room(db, _user(LEARNER), goal.goal_uuid, rooms.MAIN)["step_items"] if entry["step_uuid"] == essay)
        assert item["event"] == {"event": "approved", "note": "Strong plan. Get Ms. Lee to sign off."}


def test_cn37_steps_to_choose_from_put_active_steps_first_with_their_unread():
    with _session() as db:
        goal = _plan(db)
        visit = _goal_step(db, goal, "visit").step_uuid
        essay = _goal_step(db, goal, "essay").step_uuid
        _status(db, LEARNER, goal, {"step_uuid": visit}, StepStatus.COMPLETED)
        _status(db, LEARNER, goal, {"step_uuid": essay}, StepStatus.IN_PROGRESS)
        steps = plan_thread.thread(db, _user(LEARNER), goal.goal_uuid)["steps"]
        assert [step["step_uuid"] for step in steps] == [essay, visit]
        assert all("unread" in step and rooms.MAIN in step["rooms"] for step in steps)


def test_cn34_before_sending_the_person_sees_who_will_read_it():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        assert plan_thread.readers_line(db, goal, rooms.TEAM, LEARNER) == ["Pat Parent"]
        assert plan_thread.readers_line(db, goal, rooms.MAIN, LEARNER) == ["Tea Cher", "Cody Coach"]


def test_the_safety_rules_hold_over_the_api_for_the_wrong_person():
    """CN-32, CN-33, CN-40, CN-42, CN-54, CN-112: each forbidden thing, tried as the wrong person through the routes."""
    import asyncio

    import httpx
    from fastapi import FastAPI

    from src.core.events.database import get_db_session
    from src.routers import connect as connect_router
    from src.security.auth import get_authenticated_user

    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT, COACH)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        uuid = _uuid(db, goal)
        team_note = chats.send(db, _user(PARENT), uuid, "Team only", room=rooms.TEAM)
        chats.send(db, _user(COACH), uuid, "Staff only", room=rooms.STAFF)
        request = plan_thread.ask_for_main(db, _user(LEARNER), goal.goal_uuid, "user_7")["request_uuid"]
        plan_thread.answer_main(db, _user(PARENT), goal.goal_uuid, request, True)

        who = {"id": LEARNER}
        app = FastAPI()
        app.include_router(connect_router.router, prefix="/connect")
        app.dependency_overrides[get_db_session] = lambda: db
        app.dependency_overrides[get_authenticated_user] = lambda: _user(who["id"])
        plans = f"/connect/plans/{goal.goal_uuid}"

        class Client:
            """Requests run on this thread (the test database lives on it), as one person at a time."""

            def _call(self, method: str, url: str, **kwargs):
                async def go():
                    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
                        return await http.request(method, url, **kwargs)
                return asyncio.run(go())

            def get(self, url: str, **kwargs):
                return self._call("GET", url, **kwargs)

            def post(self, url: str, **kwargs):
                return self._call("POST", url, **kwargs)

            def put(self, url: str, **kwargs):
                return self._call("PUT", url, **kwargs)

        client = Client()

        def as_(user_id: int):
            who["id"] = user_id
            return client

        # CN-33: staff, even on the learner's team, never read or write My team, and aren't given it.
        for staff in (COACH, ADMIN):
            assert as_(staff).get(f"{plans}/thread/rooms/team").status_code == 404
            assert "Team only" not in [item["body"] for item in as_(staff).get(f"/connect/chats/{uuid}").json()["messages"]]
            assert as_(staff).post(f"/connect/chats/{uuid}/messages", json={"body": "Hi", "room": "team"}).status_code == 403
        assert as_(LEARNER).put(f"{plans}/team/user_5", json={"level": "comment"}).status_code == 422
        # CN-112: the learner and their team never read or write Staff notes.
        for person in (LEARNER, PARENT):
            assert as_(person).get(f"{plans}/thread/rooms/staff").status_code == 404
            assert as_(person).post(f"/connect/chats/{uuid}/messages", json={"body": "Hi", "room": "staff"}).status_code == 403
        # CN-32: a team member never reads the Main thread before staff approve them.
        assert as_(PARENT).get(f"{plans}/thread/rooms/all").status_code == 404
        # CN-40: only the learner shares to the Main thread.
        for person in (PARENT, COACH):
            assert as_(person).post(f"{plans}/thread/messages/{team_note['message_uuid']}/share", json={"confirm": True}).status_code == 403
        # CN-42: only staff on the plan approve a helper; only the learner asks.
        for person in (LEARNER, PARENT):
            assert as_(person).post(f"{plans}/main-requests/{request}/decide", json={"accept": True}).status_code == 403
        assert as_(PARENT).post(f"{plans}/main-requests", json={"user_uuid": "user_7"}).status_code == 403
        # CN-53, CN-54: only the learner sets access; off takes effect at once.
        assert as_(COACH).put(f"{plans}/team/user_7", json={"level": "comment"}).status_code == 403
        assert as_(LEARNER).put(f"{plans}/team/user_7", json={"level": "off"}).status_code == 200
        assert as_(PARENT).get(f"{plans}/thread/rooms/team").status_code == 404
        assert as_(PARENT).get(f"/connect/chats/{uuid}").status_code == 404


def test_cn33_staff_are_never_told_who_is_on_my_team_over_the_api():
    """CN-33 ⚠: a team member who only reads My team is left out of the people staff get for the plan's thread."""
    import asyncio

    import httpx
    from fastapi import FastAPI

    from src.core.events.database import get_db_session
    from src.routers import connect as connect_router
    from src.security.auth import get_authenticated_user

    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        uuid = _uuid(db, goal)
        chats.send(db, _user(PARENT), uuid, "Proud of you", room=rooms.TEAM)
        chats.send(db, _user(COACH), uuid, "Hi Lee", room=rooms.MAIN)
        who = {"id": COACH}
        app = FastAPI()
        app.include_router(connect_router.router, prefix="/connect")
        app.dependency_overrides[get_db_session] = lambda: db
        app.dependency_overrides[get_authenticated_user] = lambda: _user(who["id"])

        def get(user_id: int, url: str) -> dict:
            who["id"] = user_id

            async def go():
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
                    return await http.get(url)
            response = asyncio.run(go())
            assert response.status_code == 200
            return response.json()

        def people(user_id: int, body: dict) -> set[int]:
            return {person["id"] for person in body["people"]}

        for staff in (COACH, ADMIN):
            listed = [chat for chat in get(staff, "/connect/chats")["chats"] if chat["conversation_uuid"] == uuid]
            assert all(PARENT not in people(staff, chat) for chat in listed)
            detail = get(staff, f"/connect/chats/{uuid}")
            assert PARENT not in people(staff, detail) and LEARNER in people(staff, detail)
            assert "Pat" not in str(detail)
        # The learner and their team still see each other.
        assert PARENT in people(LEARNER, get(LEARNER, f"/connect/chats/{uuid}"))
        assert LEARNER in people(PARENT, get(PARENT, f"/connect/chats/{uuid}"))
