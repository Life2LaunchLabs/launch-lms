"""A plan thread, as its people open it: its rooms and who reads each, its steps, one room's feed, and what can be done there.

The thread is the plan's own conversation (workspace._goal_chat) and its rooms are worked out in
rooms.py. This adds what the thread screen needs:

- the header: which plan and organization, the rooms the viewer reads with their people (CN-30,
  CN-31, CN-34), the steps with status and unread counts, active steps first (CN-37), and progress;
- a room's feed (CN-35): messages that aren't about a step, plus one item per step that holds the
  step's messages in that room, or, narrowed to a step, that step's messages in the room;
- Share to Main thread (CN-40): the learner copies a My team message into the Main thread;
- per-plan team access (CN-41, CN-53): the learner turns a team member's access to this plan on
  (view or comment) or off, which opens or closes the plan's My team room for them at once;
- asking for a helper on the Main thread (CN-42): the learner asks, the helper accepts or declines,
  then staff approve. The request shows only in the Main thread.
"""

from __future__ import annotations

from uuid import uuid4

from fastapi import HTTPException
from sqlmodel import Session, col, select

from src.db.conversations import Conversation, ConversationMember, ConversationMessage, ConversationMessageRef
from src.db.goal_sharing import PlanCollaborator, PlanCollaboratorRequest, PlanCollaboratorRequestStatus
from src.db.goals import DONE_STEP_STATUSES, Goal, StepStatus
from src.db.organizations import Organization
from src.db.portfolio import Portfolio
from src.db.portfolio_people import PortfolioPerson
from src.db.users import PublicUser, User
from src.services.connect import chats, people, rooms, visibility, workspace
from src.services.goals import access
from src.services.goals.sharing_roles import _role, _stamp

SHARED = "shared_from_team"
MAIN_REQUEST = "main_request"
# Where a request to add a helper to the Main thread stands: the helper hasn't answered yet, then staff haven't.
ASKED = "asked"
LEVELS = ("off", "view", "comment")
ACTIVE_FIRST = {StepStatus.CHANGES_REQUESTED.value: 0, StepStatus.IN_PROGRESS.value: 1, StepStatus.SUBMITTED.value: 2, StepStatus.NOT_STARTED.value: 3}


def _value(item) -> str:
    return getattr(item, "value", item)


def _goal(db: Session, goal_uuid: str) -> Goal:
    goal = access.goal_or_404(db, goal_uuid)
    if _value(goal.status) not in workspace.LIVE:
        raise HTTPException(status_code=404, detail="Goal not found")
    return goal


def _pending_main(db: Session, goal: Goal, user: User) -> PlanCollaboratorRequest | None:
    """A request to add this person to the plan's Main thread that's waiting on them or on staff."""
    return db.exec(select(PlanCollaboratorRequest).where(
        PlanCollaboratorRequest.goal_id == goal.id, PlanCollaboratorRequest.email_normalized == (user.email or "").lower(),
        PlanCollaboratorRequest.role_key == MAIN_REQUEST, col(PlanCollaboratorRequest.status).in_([ASKED, PlanCollaboratorRequestStatus.PENDING.value]),
    )).first()


def _open(db: Session, current_user: PublicUser, goal_uuid: str) -> tuple[Goal, Conversation | None, set[str]]:
    """The plan, its thread and the rooms the viewer reads. Someone with no room (and no request waiting on them) gets a 404."""
    goal = _goal(db, goal_uuid)
    conversation = workspace.chat_for_goal(db, goal)
    readable = rooms.rooms_of(db, goal, current_user.id)
    if not readable:
        user = db.get(User, current_user.id)
        if not (user and _pending_main(db, goal, user)):
            raise HTTPException(status_code=404, detail="Goal not found")
    if conversation and readable:
        chats._membership(db, conversation.conversation_uuid, current_user.id)
    db.commit()
    return goal, conversation, readable


def _names(db: Session, ids: list[int]) -> list[dict]:
    return [summary for summary in (people.person(db, user_id) for user_id in ids) if summary]


def _room_rows(db: Session, goal: Goal, conversation: Conversation | None, viewer: int, readable: set[str]) -> list[dict]:
    by_room = rooms.room_people(db, goal)
    out = []
    for room in rooms.ROOMS:
        if room not in readable:
            continue
        # Staff notes is only worth a room once someone besides the viewer is staff on the plan, or there's something in it.
        out.append({"key": room, "name": rooms.NAMES[room], "people": _names(db, by_room[room]),
                    "can_post": bool(conversation) and workspace.can_post_in(db, conversation, viewer, room)})
    return out


def _step_counts(db: Session, goal: Goal, conversation: Conversation | None, viewer: int) -> dict[tuple[str, str], tuple[int, int]]:
    """(room, step) → (messages, unread) over what the viewer may read."""
    if not conversation:
        return {}
    member = db.exec(select(ConversationMember).where(ConversationMember.conversation_id == conversation.id, ConversationMember.user_id == viewer)).first()
    query = visibility.for_viewer(select(ConversationMessage.visibility, ConversationMessageRef.step_uuid, ConversationMessage.sender_user_id, ConversationMessage.creation_date)
                                  .join(ConversationMessageRef, ConversationMessageRef.message_id == ConversationMessage.id)
                                  .where(ConversationMessage.conversation_id == conversation.id, ConversationMessageRef.goal_id == goal.id,
                                         col(ConversationMessageRef.step_uuid).is_not(None)), db, conversation, viewer)
    counts: dict[tuple[str, str], list[int]] = {}
    for room, step_uuid, sender, created in db.exec(query).all():
        row = counts.setdefault((room, step_uuid), [0, 0])
        row[0] += 1
        if sender != viewer and (not member or not member.last_read_at or created > member.last_read_at):
            row[1] += 1
    return {key: (value[0], value[1]) for key, value in counts.items()}


def thread(db: Session, current_user: PublicUser, goal_uuid: str) -> dict:
    """A plan thread's header: the plan, its rooms with their people, its steps and progress."""
    goal, conversation, readable = _open(db, current_user, goal_uuid)
    viewer = int(current_user.id)  # type: ignore[arg-type]
    topic = workspace.topic(db, goal)
    counts = _step_counts(db, goal, conversation, viewer)
    steps = []
    for step in topic["steps"]:
        per_room = {room: {"count": counts.get((room, step["step_uuid"]), (0, 0))[0], "unread": counts.get((room, step["step_uuid"]), (0, 0))[1]} for room in readable}
        steps.append({**step, "rooms": per_room, "unread": sum(item["unread"] for item in per_room.values())})
    # Active steps first: changes asked for, in progress, waiting on review, not started; finished ones last. Plan order within each.
    order = {item["step_uuid"]: index for index, item in enumerate(steps)}
    steps.sort(key=lambda item: (ACTIVE_FIRST.get(item["status"], 4 if item["status"] in DONE_STEP_STATUSES else 3), order[item["step_uuid"]]))
    org = db.get(Organization, goal.org_id) if goal.org_id else None
    learner = people.person(db, rooms.learner_of(goal))
    user = db.get(User, viewer)
    request = _pending_main(db, goal, user) if user and rooms.MAIN not in readable else None
    return {
        "goal_uuid": goal.goal_uuid, "title": goal.title, "conversation_uuid": conversation.conversation_uuid if conversation and readable else None,
        "org": {"org_uuid": org.org_uuid, "name": org.name, "slug": org.slug} if org else None, "learner": learner,
        "mine": viewer == rooms.learner_of(goal), "external": rooms.external(goal),
        "rooms": _room_rows(db, goal, conversation, viewer, readable),
        "default_room": workspace.default_room(db, conversation, viewer) if conversation and readable else None,
        "progress": topic["progress"], "status": topic["status"], "steps": steps,
        "main_request": _request_dict(db, goal, request) if request else None,
        "team_options": viewer == rooms.learner_of(goal),
    }


def _message_ids_on_steps(goal: Goal, conversation: Conversation):
    return select(ConversationMessageRef.message_id).where(
        ConversationMessageRef.conversation_id == conversation.id, ConversationMessageRef.goal_id == goal.id, col(ConversationMessageRef.step_uuid).is_not(None),
    )


def _former(message: dict, sender: int | None, current: set[int] | None) -> dict:
    return {**message, "former": bool(current is not None and sender and sender not in current)}


def room(db: Session, current_user: PublicUser, goal_uuid: str, room_key: str, step_uuid: str | None = None, before: str | None = None) -> dict:
    """One room's feed: messages not about a step plus an item per step (CN-35), or, narrowed to a step, its messages in this room."""
    if room_key not in rooms.ROOMS:
        raise HTTPException(status_code=422, detail="No such room")
    goal, conversation, readable = _open(db, current_user, goal_uuid)
    if room_key not in readable or not conversation:
        raise HTTPException(status_code=404, detail="Room not found")
    viewer = int(current_user.id)  # type: ignore[arg-type]
    base = visibility.for_viewer(select(ConversationMessage).where(ConversationMessage.conversation_id == conversation.id), db, conversation, viewer, room_key)
    on_steps = _message_ids_on_steps(goal, conversation)
    if step_uuid:
        query = base.where(col(ConversationMessage.id).in_(on_steps.where(ConversationMessageRef.step_uuid == step_uuid)))
    else:
        query = base.where(col(ConversationMessage.id).not_in(on_steps))
    if before:
        query = query.where(ConversationMessage.creation_date < before)
    page = list(reversed(db.exec(query.order_by(col(ConversationMessage.creation_date).desc(), col(ConversationMessage.id).desc()).limit(chats.PAGE)).all()))
    from src.services.connect import reactions

    cache: dict = {chats.REACTIONS: reactions.prefetch(db, [int(message.id) for message in page])}  # type: ignore[arg-type]
    items = [] if step_uuid else _step_items(db, goal, conversation, viewer, room_key)
    # CN-55: in My team, someone taken off the team keeps their earlier messages, marked.
    current = {rooms.learner_of(goal), *rooms.room_people(db, goal)[rooms.TEAM]} if room_key == rooms.TEAM else None
    messages = [_former(chats._message_dict(db, message, viewer, cache), message.sender_user_id, current) for message in page]
    if step_uuid:
        # CN-43: narrowed to a step, an update gathered with other steps shows only this step's part.
        messages = [_only_step(message, step_uuid) for message in messages]
    return {
        "goal_uuid": goal.goal_uuid, "conversation_uuid": conversation.conversation_uuid, "room": room_key, "step_uuid": step_uuid,
        "messages": messages, "has_more": len(page) == chats.PAGE,
        "step_items": items, "can_post": workspace.can_post_in(db, conversation, viewer, room_key),
        "can_share": room_key == rooms.TEAM and viewer == rooms.learner_of(goal) and rooms.MAIN in readable,
    }


def _progress_events(message: dict) -> list[dict] | None:
    card = message.get("card") or {}
    return card.get("events") or [] if message.get("kind") == "card" and card.get("type") == workspace.PROGRESS else None


def _only_step(message: dict, step_uuid: str) -> dict:
    """A progress update as one step's view shows it: only that step's event, its body and refs, never the other steps changed with it."""
    events = _progress_events(message)
    if events is None:
        return message
    from src.services.connect.progress import _progress_body

    card = {**message["card"], "events": [event for event in events if event.get("step_uuid") == step_uuid]}
    body = _progress_body(card) if card["events"] else message.get("body") or ""
    refs = [ref for ref in message.get("refs") or [] if ref.get("kind") != "step" or ref.get("step_uuid") == step_uuid]
    return {**message, "card": card, "body": body, "preview": body, "refs": refs}


def _step_items(db: Session, goal: Goal, conversation: Conversation, viewer: int, room_key: str) -> list[dict]:
    """Each step once, at its newest activity in a room (CN-35): its status, how many messages, how many unread, the newest
    line and, when that line is a progress update, what happened to this step (so steps changed together gather into one item)."""
    topic = {step["step_uuid"]: step for step in workspace.topic(db, goal)["steps"]}
    counts = _step_counts(db, goal, conversation, viewer)
    items = []
    for (room_name, step_uuid), (total, unread) in counts.items():
        if room_name != room_key or step_uuid not in topic:
            continue
        latest = db.exec(visibility.for_viewer(select(ConversationMessage).join(ConversationMessageRef, ConversationMessageRef.message_id == ConversationMessage.id).where(
            ConversationMessage.conversation_id == conversation.id, ConversationMessageRef.goal_id == goal.id, ConversationMessageRef.step_uuid == step_uuid,
        ), db, conversation, viewer, room_key).order_by(col(ConversationMessage.creation_date).desc(), col(ConversationMessage.id).desc())).first()
        if not latest:
            continue
        step = topic[step_uuid]
        line = chats._message_dict(db, latest, viewer)
        event = next((item for item in _progress_events(line) or [] if item.get("step_uuid") == step_uuid), None)
        items.append({"step_uuid": step_uuid, "title": step["title"], "status": step["status"], "count": total, "unread": unread,
                      "latest": line, "event": {"event": event["event"], "note": event.get("note")} if event else None, "at": latest.creation_date})
    return sorted(items, key=lambda item: item["at"])


# Share to Main thread (CN-40)


def share_to_main(db: Session, current_user: PublicUser, goal_uuid: str, message_uuid: str, confirm: bool) -> dict:
    """The learner posts a copy of a My team message in the Main thread, marked as shared from My team. The original stays."""
    goal, conversation, readable = _open(db, current_user, goal_uuid)
    if current_user.id != rooms.learner_of(goal) or not conversation or rooms.MAIN not in readable:
        raise HTTPException(status_code=403, detail="Only the learner can share from My team")
    if not confirm:
        raise HTTPException(status_code=409, detail={"code": "confirm", "readers": _names(db, rooms.room_people(db, goal)[rooms.MAIN])})
    original = db.exec(visibility.for_viewer(select(ConversationMessage).where(
        ConversationMessage.conversation_id == conversation.id, ConversationMessage.message_uuid == message_uuid,
    ), db, conversation, current_user.id, rooms.TEAM)).first()
    if not original:
        raise HTTPException(status_code=404, detail="Message not found")
    sender = people.person(db, original.sender_user_id)
    card = {"type": SHARED, "from_room": rooms.TEAM, "message_uuid": original.message_uuid, "sender": sender, "sent_at": original.creation_date}
    copy = chats.post(db, conversation, current_user.id, original.body, refs=original.refs, room=rooms.MAIN, card=card, kind="text")
    steps = db.exec(select(ConversationMessageRef).where(ConversationMessageRef.message_id == original.id)).all()
    workspace.attach(db, copy, [(row.goal_id, row.step_uuid) for row in steps])
    db.commit()
    return chats._message_dict(db, copy, current_user.id)


# Team access to one plan (CN-41, CN-53, CN-54)


def _on_team(db: Session, learner_id: int, user_id: int) -> bool:
    portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == learner_id)).first()
    return bool(portfolio and db.exec(select(PortfolioPerson.id).where(PortfolioPerson.portfolio_id == portfolio.id, PortfolioPerson.user_id == user_id, PortfolioPerson.status == "active")).first())


def _person(db: Session, user_uuid: str) -> User:
    user = db.exec(select(User).where(User.user_uuid == user_uuid)).first()
    if not user:
        raise HTTPException(status_code=404, detail="Person not found")
    return user


def set_team_access(db: Session, current_user: PublicUser, goal_uuid: str, user_uuid: str, level: str) -> dict:
    """The learner gives someone on their team this plan to view or comment on, or takes it away (at once, with the plan's My team room)."""
    from src.services.school import roles as school_roles

    if level not in LEVELS:
        raise HTTPException(status_code=422, detail="Choose off, view or comment")
    goal = _goal(db, goal_uuid)
    if current_user.id != rooms.learner_of(goal):
        raise HTTPException(status_code=403, detail="Only the learner decides who on their team sees this plan")
    user = _person(db, user_uuid)
    if not _on_team(db, int(current_user.id), int(user.id)):  # type: ignore[arg-type]
        raise HTTPException(status_code=422, detail="Add them to your team first")
    if rooms.external(goal) and school_roles.is_staff(db, int(goal.org_id), int(user.id)):  # type: ignore[arg-type]
        raise HTTPException(status_code=422, detail="Staff already read the Main thread of this plan")
    row = db.exec(select(PlanCollaborator).where(PlanCollaborator.goal_id == goal.id, PlanCollaborator.user_id == user.id)).first()
    if level == "off":
        if row and row.active:
            row.active, row.in_main, row.update_date = False, False, _stamp()
            db.add(row)
    else:
        role = _role(db, goal, "commenter" if level == "comment" else "viewer")
        if not role:
            raise HTTPException(status_code=404, detail="Goal role not found")
        added = access.add_member(db, goal, int(user.id), role)  # type: ignore[arg-type]
        if not (row and row.active):
            added.in_main = False
        db.add(added)
    db.flush()
    workspace.sync_goal(db, goal)
    access.log(db, goal, current_user.id, "team.access", {"user_uuid": user_uuid, "level": level})
    db.commit()
    return team_access(db, current_user, goal_uuid)


def team_access(db: Session, current_user: PublicUser, goal_uuid: str) -> dict:
    """Who on the learner's team sees this plan, and how."""
    goal = _goal(db, goal_uuid)
    if current_user.id != rooms.learner_of(goal):
        raise HTTPException(status_code=403, detail="Only the learner sees their team's access")
    portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == current_user.id)).first()
    team = db.exec(select(PortfolioPerson.user_id).where(PortfolioPerson.portfolio_id == portfolio.id, PortfolioPerson.status == "active")).all() if portfolio else []
    rows = []
    for user_id in team:
        found = access.membership(db, goal, int(user_id))
        level = "off" if not found else "comment" if "comment" in access.normalized(found[1].capabilities) or found[1].key == "commenter" else "view"
        summary = people.person(db, int(user_id))
        if summary:
            rows.append({"user": summary, "level": level, "in_main": bool(found and found[0].in_main), "main_request": None})
    for row in rows:
        user = db.exec(select(User).where(User.user_uuid == row["user"]["user_uuid"])).first()
        request = _pending_main(db, goal, user) if user else None
        row["main_request"] = _request_dict(db, goal, request) if request else None
    return {"goal_uuid": goal_uuid, "people": rows}


# A helper on the Main thread (CN-42)


def _request_dict(db: Session, goal: Goal, item: PlanCollaboratorRequest) -> dict:
    from src.services.users.account_emails import find_user

    helper = find_user(db, item.email)
    return {"request_uuid": item.request_uuid, "status": _value(item.status), "helper": people.person(db, helper.id) if helper else None,
            "asked_by": people.person(db, item.requested_by_user_id), "creation_date": item.creation_date}


def _card_for(db: Session, conversation: Conversation, request_uuid: str) -> ConversationMessage | None:
    rows = db.exec(select(ConversationMessage).where(ConversationMessage.conversation_id == conversation.id, ConversationMessage.kind == "card")).all()
    return next((row for row in rows if (row.card or {}).get("type") == MAIN_REQUEST and row.card.get("request_uuid") == request_uuid), None)  # type: ignore[union-attr]


def _update_card(db: Session, conversation: Conversation, item: PlanCollaboratorRequest) -> None:
    message = _card_for(db, conversation, item.request_uuid)
    if message:
        message.card = {**(message.card or {}), "status": _value(item.status)}
        message.update_date = _stamp()
        db.add(message)


def ask_for_main(db: Session, current_user: PublicUser, goal_uuid: str, user_uuid: str) -> dict:
    """The learner asks to add a team member who has this plan to its Main thread. The helper answers first, then staff."""
    goal, conversation, readable = _open(db, current_user, goal_uuid)
    if current_user.id != rooms.learner_of(goal) or not rooms.external(goal) or not conversation:
        raise HTTPException(status_code=403, detail="Only the learner asks for helpers on an organization's plan")
    user = _person(db, user_uuid)
    found = access.membership(db, goal, int(user.id))  # type: ignore[arg-type]
    if not found:
        raise HTTPException(status_code=422, detail="Give them this plan first")
    if found[0].in_main:
        raise HTTPException(status_code=409, detail="They're already in the Main thread")
    if _pending_main(db, goal, user):
        raise HTTPException(status_code=409, detail="You already asked")
    now = _stamp()
    item = PlanCollaboratorRequest(request_uuid=f"main_request_{uuid4()}", goal_id=int(goal.id), requested_by_user_id=int(current_user.id),  # type: ignore[arg-type]
                                   email=user.email, email_normalized=(user.email or "").lower(), role_key=MAIN_REQUEST, status=ASKED,  # type: ignore[arg-type]
                                   creation_date=now, update_date=now)
    db.add(item)
    db.flush()
    learner = people.person(db, current_user.id) or {}
    helper = people.person(db, user.id) or {}
    # The request shows only in the Main thread: the learner and staff see it there, and the helper answers it from the thread.
    chats.post(db, conversation, current_user.id, f"Asked to add {helper.get('name', 'someone')} to the Main thread", kind="card", room=rooms.MAIN,
               card={"type": MAIN_REQUEST, "request_uuid": item.request_uuid, "status": ASKED, "helper": helper, "learner": learner, "goal_uuid": goal.goal_uuid})
    access.log(db, goal, current_user.id, "main.requested", {"request_uuid": item.request_uuid})
    db.commit()
    return _request_dict(db, goal, item)


def _request(db: Session, goal: Goal, request_uuid: str) -> PlanCollaboratorRequest:
    item = db.exec(select(PlanCollaboratorRequest).where(
        PlanCollaboratorRequest.goal_id == goal.id, PlanCollaboratorRequest.request_uuid == request_uuid, PlanCollaboratorRequest.role_key == MAIN_REQUEST,
    )).first()
    if not item:
        raise HTTPException(status_code=404, detail="Request not found")
    return item


def answer_main(db: Session, current_user: PublicUser, goal_uuid: str, request_uuid: str, accept: bool) -> dict:
    """The helper accepts (then staff approve) or declines being added to the Main thread."""
    goal = _goal(db, goal_uuid)
    item = _request(db, goal, request_uuid)
    user = db.get(User, current_user.id)
    if not user or (user.email or "").lower() != item.email_normalized:
        raise HTTPException(status_code=404, detail="Request not found")
    if _value(item.status) != ASKED:
        raise HTTPException(status_code=409, detail="This request was already answered")
    item.status = PlanCollaboratorRequestStatus.PENDING if accept else PlanCollaboratorRequestStatus.DECLINED  # type: ignore[assignment]
    item.update_date = _stamp()
    db.add(item)
    conversation = workspace.chat_for_goal(db, goal)
    if conversation:
        _update_card(db, conversation, item)
    db.commit()
    return _request_dict(db, goal, item)


def decide_main(db: Session, current_user: PublicUser, goal_uuid: str, request_uuid: str, approve: bool) -> dict:
    """Staff on the plan approve or turn down a helper who accepted. Approved, they read and write in the Main thread from now on."""
    goal = _goal(db, goal_uuid)
    if current_user.id not in rooms.staff_on(db, goal) | rooms.admins_of(db, goal):
        raise HTTPException(status_code=403, detail="Only staff on this plan approve helpers")
    item = _request(db, goal, request_uuid)
    if _value(item.status) != PlanCollaboratorRequestStatus.PENDING.value:
        raise HTTPException(status_code=409, detail="The helper hasn't accepted yet" if _value(item.status) == ASKED else "This request was already decided")
    from src.services.users.account_emails import find_user

    helper = find_user(db, item.email)
    found = access.membership(db, goal, int(helper.id)) if helper else None  # type: ignore[arg-type]
    if approve and not found:
        raise HTTPException(status_code=409, detail="The learner took this plan away from them")
    item.status = PlanCollaboratorRequestStatus.APPROVED if approve else PlanCollaboratorRequestStatus.DECLINED
    item.resolved_by_user_id, item.update_date = current_user.id, _stamp()
    db.add(item)
    if approve and found:
        found[0].in_main, found[0].update_date = True, _stamp()
        db.add(found[0])
        db.flush()
    workspace.sync_goal(db, goal)
    conversation = workspace.chat_for_goal(db, goal)
    if conversation:
        _update_card(db, conversation, item)
    db.commit()
    return _request_dict(db, goal, item)


def readers_line(db: Session, goal: Goal, room_key: str, viewer: int) -> list[str]:
    """Who besides the sender will read a message in this room (CN-34)."""
    return [item["name"] for item in _names(db, [user_id for user_id in rooms.room_people(db, goal)[room_key] if user_id != viewer])]

