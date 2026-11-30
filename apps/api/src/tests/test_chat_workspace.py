"""Chats as the shared workspace on plans: tags, plan and step filters, progress cards, and who's in them."""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.conversations import DirectChatOpen
from src.db.goals import Goal, GoalStatus, GoalStep, StepStatus, StepStatusChange
from src.db.organizations import Organization
from src.db.goal_sharing import PlanInvitation
from src.services.connect import chats, legacy_comments, rooms, workspace
from src.services.goals import goals, sharing
from src.services.messages import create_inbox_message
from src.services.school import views
from src.tests.test_goal_sharing import OTHER_EMAIL, _join, _personal, _session
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _issue, _outside, _published, _user


def _plan(db) -> Goal:
    return _issue(db, _published(db, {"key": "visit", "type": "task", "title": "Visit a campus"},
                                 {"key": "essay", "type": "task", "title": "Write your essay", "review_required": True}))


def _steps(db, goal: Goal) -> dict[str, str]:
    return {step.title: step.step_uuid for step in db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).all()}


def _org_chat(db, user_id: int = LEARNER) -> dict:
    listed = chats.list_chats(db, _user(user_id))["chats"]
    return next(chat for chat in listed if chat["kind"] == "school")


def _thread(db, goal: Goal, user_id: int = LEARNER) -> str:
    """The plan's own thread (CN-32): where its talk and progress go."""
    return workspace.goal_chat(db, _user(user_id), goal.goal_uuid)["conversation_uuid"]


def _status(db, user_id: int, goal: Goal, step_uuid: str, status: StepStatus) -> None:
    goals.change_status(db, _user(user_id), goal.goal_uuid, step_uuid, StepStatusChange(status=status))


def test_a_plan_from_an_organization_connects_the_learner_to_it():
    with _session() as db:
        goal = _plan(db)
        chat = next(chat for chat in chats.list_chats(db, _user(LEARNER))["chats"] if chat["kind"] == workspace.GOAL)
        # Its own thread, not the learner's chat with the organization (CN-32).
        assert chat["title"] == "College ready" and [person["username"] for person in chat["people"]] == ["teacher"]
        assert not any(item["kind"] == "school" for item in chats.list_chats(db, _user(LEARNER))["chats"])
        assert chat["last_message"]["body"] == "Started College ready" and chat["last_message"]["card"]["type"] == workspace.PROGRESS
        topic = chats.get_chat(db, _user(LEARNER), chat["conversation_uuid"])["topics"][0]
        assert (topic["goal_uuid"], topic["title"], topic["count"]) == (goal.goal_uuid, "College ready", 1)
        assert [step["title"] for step in topic["steps"]] == ["Visit a campus", "Write your essay"]
        assert topic["progress"] == {"done": 0, "total": 2, "submitted": 0, "behind": 0}


def test_a_comment_on_a_step_is_a_message_that_tags_it_and_the_chat_filters_by_plan_then_step():
    with _session() as db:
        goal = _plan(db)
        steps = _steps(db, goal)
        uuid = _thread(db, goal)
        visit = f"<step:{goal.goal_uuid}/{steps['Visit a campus']}>"
        sent = chats.send(db, _user(LEARNER), uuid, f"{visit} which campus first?")
        assert [ref["kind"] for ref in sent["refs"]] == ["step"] and sent["refs"][0]["plan_title"] == "College ready"
        assert sent["preview"] == "Visit a campus which campus first?"
        chats.send(db, _user(ADMIN), uuid, "Hi Lee, welcome!")
        chats.send(db, _user(ADMIN), uuid, f"<plan:{goal.goal_uuid}> looks good overall")
        everything = chats.get_chat(db, _user(LEARNER), uuid)["messages"]
        assert len(everything) == 4
        # Everything in a plan's own thread is about that plan.
        on_plan = chats.get_chat(db, _user(LEARNER), uuid, goal_uuid=goal.goal_uuid)["messages"]
        assert [item["preview"] for item in on_plan] == ["Started College ready", "Visit a campus which campus first?", "Hi Lee, welcome!", "College ready looks good overall"]
        on_step = chats.get_chat(db, _user(ADMIN), uuid, goal_uuid=goal.goal_uuid, step_uuid=steps["Visit a campus"])["messages"]
        assert [item["preview"] for item in on_step] == ["Visit a campus which campus first?"]
        # The plan's chat button knows the counts, so each step can show its own.
        found = workspace.goal_chat(db, _user(LEARNER), goal.goal_uuid)
        assert found["conversation_uuid"] == uuid and found["can_post"] and found["counts"][steps["Visit a campus"]] == 1 and found["count"] == 4


def test_tags_only_keep_plans_in_this_chat():
    with _session() as db:
        goal = _plan(db)
        other = _personal(db, OTHER, "Someone else's plan")["goal_uuid"]
        uuid = _thread(db, goal)
        sent = chats.send(db, _user(LEARNER), uuid, f"<plan:{other}> <plan:{goal.goal_uuid}> <step:{goal.goal_uuid}/goal_step_missing> hi")
        assert sent["body"] == f"<plan:{goal.goal_uuid}> hi" and [ref["goal_uuid"] for ref in sent["refs"]] == [goal.goal_uuid]
        with pytest.raises(HTTPException) as empty:
            chats.send(db, _user(LEARNER), uuid, f"<plan:{other}>")
        assert empty.value.status_code == 422
        with pytest.raises(HTTPException) as elsewhere:
            chats.get_chat(db, _user(LEARNER), uuid, goal_uuid=other)
        assert elsewhere.value.status_code == 404


def test_progress_posts_as_cards_that_gather_per_person():
    with _session() as db:
        goal = _plan(db)
        steps = _steps(db, goal)
        uuid = _thread(db, goal)
        _status(db, LEARNER, goal, steps["Visit a campus"], StepStatus.COMPLETED)
        _status(db, LEARNER, goal, steps["Write your essay"], StepStatus.COMPLETED)
        messages = chats.get_chat(db, _user(ADMIN), uuid)["messages"]
        assert [item["body"] for item in messages] == ["Started College ready", "Finished 1 step and turned in 1 step"]
        assert [event["event"] for event in messages[-1]["card"]["events"]] == ["finished", "turned_in"]
        _status(db, ADMIN, goal, steps["Write your essay"], StepStatus.COMPLETED)
        assert chats.get_chat(db, _user(LEARNER), uuid)["messages"][-1]["body"] == "Approved Write your essay"
        on_essay = chats.get_chat(db, _user(LEARNER), uuid, goal_uuid=goal.goal_uuid, step_uuid=steps["Write your essay"])["messages"]
        assert [item["body"] for item in on_essay] == ["Finished 1 step and turned in 1 step", "Approved Write your essay"]
        topic = chats.get_chat(db, _user(LEARNER), uuid)["topics"][0]
        assert topic["progress"]["done"] == 2


def test_a_personal_plan_talks_in_its_own_chat_once_someone_else_is_on_it():
    with _session() as db:
        uuid = _personal(db)["goal_uuid"]
        assert workspace.goal_chat(db, _user(LEARNER), uuid)["conversation_uuid"] is None
        _join(db, uuid, OTHER, OTHER_EMAIL, "commenter")
        _join(db, uuid, ADMIN, "t@example.com", "viewer")
        found = workspace.goal_chat(db, _user(ADMIN), uuid)
        assert found["title"] == "Earn a nursing degree" and found["can_post"] is False
        with pytest.raises(HTTPException) as viewer:
            chats.send(db, _user(ADMIN), found["conversation_uuid"], "Me too")
        assert viewer.value.status_code == 403
        sent = chats.send(db, _user(LEARNER), found["conversation_uuid"], f"<plan:{uuid}> thinking about nursing school")
        assert chats.list_chats(db, _user(ADMIN))["chats"][0]["last_message"]["message_uuid"] == sent["message_uuid"]
        member = sharing.leave(db, _user(ADMIN), uuid)
        assert member
        with pytest.raises(HTTPException):
            chats.get_chat(db, _user(ADMIN), found["conversation_uuid"])


def _direct_chats(db, user_id: int) -> list[dict]:
    return [chat for chat in chats.list_chats(db, _user(user_id))["chats"] if chat["kind"] in ("direct", workspace.GOAL)]


def test_cn32_a_plan_shared_with_one_person_talks_in_its_own_thread_not_their_direct_chat():
    with _session() as db:
        uuid = _personal(db)["goal_uuid"]
        # She gives her mom the plan: it gets its own thread, and their talk about it goes to its My team room.
        _join(db, uuid, OTHER, OTHER_EMAIL, "commenter")
        found = workspace.goal_chat(db, _user(LEARNER), uuid)
        assert found["conversation_uuid"] and found["can_post"]
        assert chats._direct(db, LEARNER, OTHER) is None or chats._direct(db, LEARNER, OTHER).conversation_uuid != found["conversation_uuid"]
        asked = chats.send(db, _user(LEARNER), found["conversation_uuid"], "Can you help me pick a school?")
        answered = chats.send(db, _user(OTHER), found["conversation_uuid"], "Yes! Let's look tonight.")
        assert (asked["room"], answered["room"]) == ("team", "team")
        assert workspace.goal_chat(db, _user(OTHER), uuid)["conversation_uuid"] == found["conversation_uuid"]


def test_tagging_someone_who_cant_see_the_plan_invites_them_as_a_commenter():
    with _session() as db:
        uuid = _personal(db)["goal_uuid"]
        _join(db, uuid, ADMIN, "t@example.com", "commenter")
        chat = workspace.goal_chat(db, _user(LEARNER), uuid)["conversation_uuid"]
        sent = chats.send(db, _user(LEARNER), chat, f"<plan:{uuid}> <user:user_3> can you look at this?")
        assert [(item["user"]["username"], item["status"]) for item in sent["mentions"]] == [("sam", "invited")]
        invitation = db.exec(select(PlanInvitation)).all()[-1]
        sharing.respond_to_invitation(db, _user(OTHER), invitation.invitation_uuid, True)
        # Three people on it now: still the plan's one thread.
        group = workspace.goal_chat(db, _user(OTHER), uuid)["conversation_uuid"]
        assert group == chat
        assert chats.send(db, _user(OTHER), group, "Looks good!")["sender"]["username"] == "sam"


def test_the_migration_moves_older_comments_into_the_plans_chat_on_their_step():
    with _session() as db:
        goal = _plan(db)
        steps = _steps(db, goal)
        legacy_comments.GOALCOMMENT.create(db.connection())
        insert = legacy_comments.GOALCOMMENT.insert()
        db.connection().execute(insert, [
            {"id": 1, "goal_id": goal.id, "step_uuid": steps["Visit a campus"], "parent_id": None, "author_user_id": ADMIN, "body": "Try the open day", "creation_date": NOW, "update_date": NOW},
            {"id": 2, "goal_id": goal.id, "step_uuid": None, "parent_id": 1, "author_user_id": LEARNER, "body": "Will do", "creation_date": NOW, "update_date": NOW},
        ])
        assert legacy_comments.move_all(db) == 2
        db.commit()
        uuid = workspace.goal_chat(db, _user(LEARNER), goal.goal_uuid)["conversation_uuid"]
        on_step = chats.get_chat(db, _user(LEARNER), uuid, goal_uuid=goal.goal_uuid, step_uuid=steps["Visit a campus"])["messages"]
        assert [(item["sender"]["username"], item["preview"]) for item in on_step] == [("teacher", "Visit a campus Try the open day"), ("lee", "Visit a campus Will do")]


def test_a_learner_tagging_their_organization_elsewhere_shares_it_there():
    with _session() as db:
        _plan(db)
        _outside(db)  # Sam is a friend from outside: learners never message each other (CN-03)
        _join(db, _personal(db)["goal_uuid"], OTHER, OTHER_EMAIL, "commenter")
        direct = chats.open_direct(db, _user(LEARNER), DirectChatOpen(handle="sam"))
        org = db.get(Organization, 1)
        chats.send(db, _user(LEARNER), direct["conversation_uuid"], f"Asking <org:{org.org_uuid}> about it")
        last = chats.get_chat(db, _user(ADMIN), _org_chat(db, ADMIN)["conversation_uuid"])["messages"][-1]
        assert last["body"] == "Tagged Studio in a chat with Sam Other" and last["card"]["excerpt"] == "Asking @Studio about it"


def test_admins_read_a_learners_plan_thread_without_being_on_the_plan():
    with _session() as db:
        goal = _plan(db)
        # An admin with no role on the plan reads along.
        goal.owner_user_id = LEARNER
        db.add(goal)
        db.commit()
        conversation = workspace.chat_for_goal(db, goal)
        db.commit()
        assert ADMIN not in rooms.staff_on(db, goal)
        seen = views.student_chat(db, _user(ADMIN), 1, LEARNER, goal_uuid=goal.goal_uuid)
        assert seen["conversation_uuid"] == conversation.conversation_uuid
        assert [item["body"] for item in seen["messages"]] == ["Started College ready"]


def test_a_message_sent_while_filtered_is_about_that_step_without_saying_so():
    with _session() as db:
        goal = _plan(db)
        steps = _steps(db, goal)
        uuid = _thread(db, goal)
        sent = chats.send(db, _user(LEARNER), uuid, "which campus first?", {"goal_uuid": goal.goal_uuid, "step_uuid": steps["Visit a campus"]})
        assert sent["body"] == "which campus first?" and sent["preview"] == "which campus first?"
        assert [(ref["kind"], ref["title"], ref.get("scope")) for ref in sent["refs"]] == [("step", "Visit a campus", True)]
        on_step = chats.get_chat(db, _user(ADMIN), uuid, goal_uuid=goal.goal_uuid, step_uuid=steps["Visit a campus"])["messages"]
        assert [item["body"] for item in on_step] == ["which campus first?"]


def test_tagging_your_plan_from_elsewhere_asks_before_sharing_it_with_the_chat():
    with _session() as db:
        goal = _plan(db)
        mine = _personal(db, LEARNER, "Personality assessment")["goal_uuid"]
        uuid = _thread(db, goal)
        assert mine in [plan["goal_uuid"] for plan in chats_plans(db)]
        with pytest.raises(HTTPException) as asked:
            chats.send(db, _user(LEARNER), uuid, f"<plan:{mine}> would this count?")
        detail = asked.value.detail
        assert asked.value.status_code == 409 and detail["code"] == "needs_access"
        assert [(plan["title"], plan["how"], [person["username"] for person in plan["people"]]) for plan in detail["plans"]] == [("Personality assessment", "share", ["teacher"])]
        # Sent without sharing, the teacher sees that it's a private plan.
        chats.send(db, _user(LEARNER), uuid, f"<plan:{mine}> would this count?", share={})
        hidden = chats.get_chat(db, _user(ADMIN), uuid)["messages"][-1]
        assert hidden["refs"][0]["hidden"] and hidden["preview"] == "Private plan would this count?"
        sent = chats.send(db, _user(LEARNER), uuid, f"<plan:{mine}> here it is", share={mine: ["user_1"]})
        assert sent["shared"] == {mine: "shared"}
        shown = chats.get_chat(db, _user(ADMIN), uuid)["messages"]
        assert [item["preview"] for item in shown[-2:]] == ["Personality assessment would this count?", "Personality assessment here it is"]
        # Once shared, tagging it again needs no question, and it never becomes one of the chat's plans.
        chats.send(db, _user(LEARNER), uuid, f"<plan:{mine}> again")
        assert mine not in [topic["goal_uuid"] for topic in chats.get_chat(db, _user(LEARNER), uuid)["topics"]]


def chats_plans(db):
    from src.services.connect import linking

    return linking.my_plans(db, _user(LEARNER))


def test_an_assigned_plan_waiting_for_a_yes_is_an_invitation_in_the_organizations_chat():
    with _session() as db:
        goal = _issue(db, _published(db, {"key": "visit", "type": "task", "title": "Visit a campus"}), status=GoalStatus.PENDING)
        chat = _org_chat(db)
        card = chat["last_message"]["card"]
        assert (card["type"], card["state"], card["for_me"]) == ("invitation", "pending", True)
        assert chat["last_message"]["body"] == "Studio invited you to start College ready"
        staff = chats.get_chat(db, _user(ADMIN), chat["conversation_uuid"])["messages"][-1]["card"]
        assert staff["for_me"] is False and staff["for_name"]
        goals.respond(db, _user(LEARNER), goal.goal_uuid, True)
        messages = chats.get_chat(db, _user(LEARNER), chat["conversation_uuid"])["messages"]
        assert [item["card"]["type"] for item in messages] == ["invitation"] and messages[0]["card"]["state"] == "accepted"
        # Once started, the plan talks in its own thread.
        started = chats.get_chat(db, _user(LEARNER), _thread(db, goal))["messages"]
        assert [item["card"]["type"] for item in started] == [workspace.PROGRESS]


def test_an_organizations_notice_is_a_message_from_it():
    with _session() as db:
        org = db.exec(select(Organization)).first()
        create_inbox_message(db, recipient_user_id=LEARNER, sender_org_id=org.id, message_type="invitation", subject=f"Invitation to join {org.name}",
                             body=f"{org.name} invited you to join as Learner.", action_kind="organization_invitation", action_data={"invitation_uuid": "x"})
        create_inbox_message(db, recipient_user_id=LEARNER, sender_org_id=org.id, message_type="welcome", subject="Welcome", body="Glad you're here")
        db.commit()
        chat = _org_chat(db)
        messages = chats.get_chat(db, _user(LEARNER), chat["conversation_uuid"])["messages"]
        assert [(item["card"]["type"], item["card"].get("state")) for item in messages] == [("invitation", "pending"), ("notice", None)]
        # Delivered once, however often the list loads.
        chats.list_chats(db, _user(LEARNER))
        assert len(chats.get_chat(db, _user(LEARNER), chat["conversation_uuid"])["messages"]) == 2


def test_a_resource_tag_shows_its_title_and_link_when_the_sender_can_see_it():
    from sqlmodel import SQLModel
    from src.db.resources import Resource, ResourceChannel, ResourceChannelResource

    with _session() as db:
        SQLModel.metadata.create_all(db.get_bind(), tables=[Resource.__table__, ResourceChannel.__table__, ResourceChannelResource.__table__])  # type: ignore[attr-defined]
        for channel_id, audience in ((1, "org"), (2, "staff")):
            db.add(ResourceChannel(id=channel_id, org_id=1, channel_uuid=f"channel_{channel_id}", name=f"Channel {channel_id}", audience=audience, creation_date=NOW, update_date=NOW))
            db.add(Resource(id=channel_id, org_id=1, resource_uuid=f"resource_{channel_id}", title=f"Guide {channel_id}", resource_type="guide",
                            external_url=f"https://example.com/{channel_id}", creation_date=NOW, update_date=NOW))
            db.add(ResourceChannelResource(channel_id=channel_id, resource_id=channel_id))
        db.commit()
        goal = _plan(db)
        uuid = _thread(db, goal)
        sent = chats.send(db, _user(LEARNER), uuid, "Have a look <resource:resource_1> <resource:resource_2>")
        assert sent["body"] == "Have a look <resource:resource_1>"
        assert [(ref["kind"], ref["title"], ref["url"]) for ref in sent["refs"]] == [("resource", "Guide 1", "https://example.com/1")]
        assert workspace.plain(db, sent["body"], sent["refs"], LEARNER) == "Have a look Guide 1"


def test_the_invitation_emails_link_opens_the_chat_holding_that_invitation(monkeypatch):
    from src.services.connect import inbox
    from src.services.goals import invitation_emails

    sent: list[str] = []
    monkeypatch.setattr(invitation_emails, "send_email", lambda to, subject, body: sent.append(body))
    with _session() as db:
        uuid = _personal(db)["goal_uuid"]
        invitation = sharing.create_invitation(db, _user(LEARNER), uuid, sharing.PlanInvitationCreate(email=OTHER_EMAIL, role_key="commenter"))
        # Sam has an account, so the email opens the invitation itself, not a list of chats.
        assert f"/connect/invitation/{invitation['invitation_uuid']}" in sent[-1] and "/signup" not in sent[-1]
        found = inbox.find_invitation(db, _user(OTHER), invitation["invitation_uuid"])
        assert found["state"] == "pending"
        messages = chats.get_chat(db, _user(OTHER), found["conversation_uuid"])["messages"]
        card = next(item["card"] for item in messages if item["message_uuid"] == found["message_uuid"])
        assert (card["type"], card["state"], card["for_me"]) == ("invitation", "pending", True)
        # Nobody else can use the link to find it.
        with pytest.raises(HTTPException) as denied:
            inbox.find_invitation(db, _user(ADMIN), invitation["invitation_uuid"])
        assert denied.value.status_code == 404


def test_cn52_a_plan_invitation_answered_before_opening_connect_opens_no_one_to_one_chat(monkeypatch):
    """The plan's own thread is where the two of them talk: an invitation already accepted isn't placed in a direct chat."""
    from src.services.connect import inbox
    from src.services.goals import invitation_emails

    monkeypatch.setattr(invitation_emails, "send_email", lambda to, subject, body: None)
    with _session() as db:
        uuid = _personal(db)["goal_uuid"]
        invitation = sharing.create_invitation(db, _user(LEARNER), uuid, sharing.PlanInvitationCreate(email=OTHER_EMAIL, role_key="commenter"))
        sharing.respond_to_invitation(db, _user(OTHER), invitation["invitation_uuid"], True)
        # Sam opens Connect for the first time, and so does the learner.
        chats.list_chats(db, _user(OTHER))
        assert chats._direct(db, min(LEARNER, OTHER), max(LEARNER, OTHER)) is None
        assert all(chat["kind"] != "direct" for chat in chats.list_chats(db, _user(LEARNER))["chats"])
        # The email's link still opens the invitation, showing it was accepted.
        assert inbox.find_invitation(db, _user(OTHER), invitation["invitation_uuid"])["state"] == "accepted"
