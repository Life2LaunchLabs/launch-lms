"""Chats as the shared workspace on someone's plans.

Every plan with people on it talks in one chat. A plan an organization gave a learner (an
assignment, a badge) talks in the learner's chat with that organization, alongside their other
plans with it; a personal plan talks in a chat of its own once someone else is on it. A plan only
two people are on talks in their direct chat, so the same two people never have two chats. A message
tags plans, steps, people and organizations inline as tokens (``<step:goal_uuid/step_uuid>``),
so the chat filters by plan and then by step: a comment on a step is just a message that tags
it. The app posts each plan's progress there as cards (see progress.py), and older goal comments move in the
first time their plan's chat is opened.
"""

from __future__ import annotations

import re
from datetime import date
from uuid import uuid4

from fastapi import HTTPException
from sqlmodel import Session, col, func, select

from src.db.conversations import Conversation, ConversationMember, ConversationMessage, ConversationMessageRef
from src.db.goals import DONE_STEP_STATUSES, Goal, GoalOwnership, GoalSource, GoalStage, GoalStatus, GoalStep, StepProgress, StepStatus
from src.db.organizations import Organization
from src.db.resources import Resource
from src.db.goal_sharing import PlanCollaborator, PlanCollaboratorRequestCreate, PlanInvitationCreate, PlanRole
from src.db.users import PublicUser, User
from src.services.connect import chats, cohort, pairs, people, portfolio_talk, rooms, visibility
from src.services.goals import access
from src.services.goals.sharing_roles import _stamp, org_summary
from src.services.school import chats as school_chats, roles

GOAL = "goal"
KINDS = (school_chats.SCHOOL, GOAL)
# Chats with plans to filter by: a learner's and a plan's, an assignment's cohort chats, and direct chats (about a portfolio).
TOPIC_KINDS = (*KINDS, cohort.COHORT, portfolio_talk.DIRECT)
PROGRESS = "plan_progress"
ORG_MENTION = "org_mention"
TOKEN = re.compile(r"<(plan|step|user|org|resource):([A-Za-z0-9_.-]+)(?:/([A-Za-z0-9_.-]+))?>")
# Plans a chat is about: waiting to be accepted, under way, or finished.
LIVE = (GoalStatus.PENDING.value, GoalStatus.ACTIVE.value, GoalStatus.FINISHED.value)
INVITE_ROLE = "commenter"
ORG_SOURCES = (GoalSource.ASSIGNMENT.value, GoalSource.JOINED.value)


def _value(item) -> str:
    return getattr(item, "value", item)


def _external(goal: Goal) -> bool:
    """A plan an organization gave the learner: assigned to them, or one of its plans they joined."""
    return _value(goal.ownership) == GoalOwnership.EXTERNAL.value and _value(goal.source) in ORG_SOURCES and bool(goal.org_id and goal.subject_user_id)


def _goal_key(goal_id: int) -> str:
    return f"goal:{goal_id}"


# Who's in a chat


def org_goals(db: Session, org_id: int, student_id: int) -> list[Goal]:
    """The plans an organization gave this learner, unless they turned them down or they were archived."""
    return list(db.exec(select(Goal).where(
        Goal.org_id == org_id, Goal.subject_user_id == student_id, Goal.ownership == GoalOwnership.EXTERNAL.value,
        col(Goal.source).in_(ORG_SOURCES), col(Goal.status).in_(LIVE),
    ).order_by(col(Goal.id))).all())


def plan_people(db: Session, org_id: int, student_id: int) -> set[int]:
    """Everyone with a role that lets them comment on the learner's plans with this organization."""
    goals = org_goals(db, org_id, student_id)
    if not goals:
        return set()
    rows = db.exec(select(PlanCollaborator.user_id, PlanRole.key, PlanRole.capabilities).join(PlanRole, PlanRole.id == PlanCollaborator.role_id).where(
        col(PlanCollaborator.goal_id).in_([goal.id for goal in goals]), PlanCollaborator.active == True,  # noqa: E712
    )).all()
    commenters = {int(user_id) for user_id, key, granted in rows if key == "plan_admin" or "comment" in access.normalized(granted)}
    # Only the organization's staff: helpers the learner brought in talk in that plan's own chat (see helper_chat).
    return ((commenters | {int(goal.owner_user_id) for goal in goals}) & roles.staff_ids(db, org_id)) - {student_id}


def _goal_people(db: Session, goal: Goal) -> set[int]:
    """Everyone who can see a personal plan."""
    ids = {goal.owner_user_id, goal.subject_user_id, *db.exec(select(PlanCollaborator.user_id).where(
        PlanCollaborator.goal_id == goal.id, PlanCollaborator.active == True,  # noqa: E712
    )).all()}
    return {int(user_id) for user_id in ids if user_id and "view_plan" in access.capabilities(db, goal, int(user_id))}


def _set_members(db: Session, conversation: Conversation, wanted: set[int]) -> None:
    now = _stamp()
    current = {member.user_id: member for member in db.exec(select(ConversationMember).where(ConversationMember.conversation_id == conversation.id)).all()}
    for user_id in wanted - set(current):
        db.add(ConversationMember(conversation_id=int(conversation.id), user_id=user_id, status="active", creation_date=now, update_date=now))  # type: ignore[arg-type]
    for user_id, member in current.items():
        if user_id not in wanted:
            db.delete(member)
    db.flush()


def _goal_chat(db: Session, goal: Goal, create: bool) -> Conversation | None:
    """A plan's own thread, once someone besides its learner reads it, with its rooms' readers brought up to date (rooms.py).

    Every plan has its own thread (CN-32): an organization's plan as soon as its staff are on it, a personal plan once
    the learner gives someone on their team access. Plans no longer talk in a pair's direct chat (CN-52).
    """
    conversation = db.exec(select(Conversation).where(Conversation.direct_key == _goal_key(int(goal.id)))).first()  # type: ignore[arg-type]
    if not conversation:
        if not create or len(rooms.readers(db, goal)) < 2:
            return None
        now = _stamp()
        conversation = Conversation(conversation_uuid=f"chat_{uuid4()}", kind=GOAL, direct_key=_goal_key(int(goal.id)), title=goal.title,  # type: ignore[arg-type]
                                    org_id=goal.org_id, created_by_user_id=goal.owner_user_id, creation_date=now, update_date=now)
        db.add(conversation)
        db.flush()
    elif conversation.title != goal.title:
        conversation.title = goal.title
        db.add(conversation)
    rooms.sync(db, conversation, goal)
    return conversation


def helpers_on(db: Session, goal: Goal) -> set[int]:
    """People a learner brought onto a plan an organization gave them, such as a parent: not its staff."""
    return roles.helper_ids(db, int(goal.org_id), [int(goal.id)]) if _external(goal) else set()  # type: ignore[arg-type]


def helper_chat(db: Session, goal: Goal, create: bool = True) -> Conversation | None:
    """The plan's own thread. Helpers only ever talk there, so they never see the learner's other plans or their chat with the organization."""
    return _goal_chat(db, goal, create)


def chat_for_goal(db: Session, goal: Goal, create: bool = True, viewer_id: int | None = None) -> Conversation | None:
    """The thread a plan talks in, with its people brought up to date. None while nobody else is on it (or an organization's plan isn't live)."""
    if _external(goal) and _value(goal.status) not in LIVE:
        return None
    return _goal_chat(db, goal, create)


def goals_in(db: Session, conversation: Conversation) -> list[Goal]:
    """The plans a chat is about, in the order they started."""
    key = conversation.direct_key or ""
    if conversation.kind == school_chats.SCHOOL and key.startswith("school:"):
        _, org_id, student_id = key.split(":")
        return org_goals(db, int(org_id), int(student_id))
    if conversation.kind == GOAL and key.startswith("goal:"):
        goal = db.get(Goal, int(key.split(":")[1]))
        return [goal] if goal else []
    return []


def sync_goal(db: Session, goal: Goal) -> None:
    """Bring a plan's thread up to date after its people change (and the learner's old chat with the organization, while it lasts)."""
    if _external(goal) and school_chats.find(db, int(goal.org_id), int(goal.subject_user_id)):  # type: ignore[arg-type]
        school_chats.school_chat(db, int(goal.org_id), int(goal.subject_user_id))  # type: ignore[arg-type]
    _goal_chat(db, goal, create=_external(goal) and _value(goal.status) in LIVE)


def can_post_in(db: Session, conversation: Conversation, user_id: int, room: str) -> bool:
    """Whether this person may write in a room of a plan thread: its learner and staff always, anyone else who can comment on the plan."""
    goal = rooms.goal_of(db, conversation)
    if not goal or room not in rooms.rooms_of(db, goal, user_id):
        return False
    if user_id == rooms.learner_of(goal) or room == rooms.STAFF or user_id in rooms.staff_on(db, goal) | rooms.admins_of(db, goal):
        return True
    return "comment" in access.capabilities(db, goal, user_id)


def default_room(db: Session, conversation: Conversation, user_id: int) -> str:
    """Where a message goes in a plan thread when its sender doesn't say: the Main thread if they read it, else My team."""
    goal = rooms.goal_of(db, conversation)
    readable = rooms.rooms_of(db, goal, user_id) if goal else set()
    if goal and not rooms.external(goal):
        return rooms.TEAM
    return rooms.MAIN if rooms.MAIN in readable or not readable else next(iter(sorted(readable)))


def can_post(db: Session, conversation: Conversation, user_id: int) -> bool:
    """Whether a member may write here: everyone in an organization chat, and in a plan thread anyone who may write in one of its rooms."""
    if conversation.kind == cohort.COHORT:
        return cohort.can_post(db, conversation)
    if conversation.kind != GOAL:
        return True
    return any(can_post_in(db, conversation, user_id, room) for room in rooms.ROOMS)


# Tags in a message


def _step(db: Session, goal: Goal, step_uuid: str | None) -> GoalStep | None:
    return db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.step_uuid == step_uuid)).first() if step_uuid else None


def _taggable(db: Session, goal_uuid: str, sender_id: int | None) -> Goal | None:
    """A plan from outside the chat that its sender can see, so they can point to it here."""
    goal = db.exec(select(Goal).where(Goal.goal_uuid == goal_uuid)).first() if sender_id else None
    return goal if goal and _value(goal.status) in LIVE and "view_plan" in access.capabilities(db, goal, int(sender_id)) else None  # type: ignore[arg-type]


def prepare(db: Session, conversation: Conversation, body: str, sender_id: int | None = None, scope: dict | None = None) -> tuple[str, list[dict], list[tuple[int | None, str | None]]]:
    """A message's text with only the tags that resolve here kept, what it tags, and the plan rows to filter it by.

    Plans outside the chat stay tagged when their sender can see them. ``scope`` is the plan or
    step the chat was filtered to: the message is about it without saying so in its text. A
    cohort chat's plan is its assignment, and its steps are the template's (see cohort.py).
    """
    goals = {goal.goal_uuid: goal for goal in goals_in(db, conversation)}
    in_cohort = conversation.kind == cohort.COHORT
    refs: list[dict] = []
    rows: list[tuple[int | None, str | None]] = []

    def add(ref: dict, goal: Goal | None = None, step_uuid: str | None = None, uuids: list[str] | None = None) -> None:
        if not any({**item, "scope": False} == {**ref, "scope": False} for item in refs):
            refs.append(ref)
        row = (int(goal.id), step_uuid) if goal and goal.goal_uuid in goals else (None, step_uuid) if ref.get("cohort") and step_uuid else None  # type: ignore[arg-type]
        for item in [row] if row else [(None, uuid) for uuid in uuids or []]:
            if item not in rows:
                rows.append(item)

    def keep(match: re.Match) -> str:
        kind, first, second = match.groups()
        ref: dict | None = None
        if kind in ("plan", "step") and in_cohort and (ref := cohort.tag(db, conversation, kind, first, second)):
            add(ref, step_uuid=ref.get("step_uuid"))
        elif kind in ("plan", "step") and (about := portfolio_talk.tag(db, conversation, kind, first, second)):
            ref = about[0]
            add(ref, uuids=about[1])
        elif kind in ("plan", "step"):
            goal = goals.get(first) or _taggable(db, first, sender_id)
            step = _step(db, goal, second) if goal and kind == "step" else None
            if goal and (kind == "plan" or step):
                ref = {"kind": kind, "goal_uuid": first, **({"step_uuid": second} if step else {}), **({} if first in goals else {"outside": True})}
                add(ref, goal, second if step else None)
        elif kind == "user" and db.exec(select(User.id).where(User.user_uuid == first)).first():
            add(ref := {"kind": "user", "user_uuid": first})
        elif kind == "org" and db.exec(select(Organization.id).where(Organization.org_uuid == first)).first():
            add(ref := {"kind": "org", "org_uuid": first})
        elif kind == "resource" and _shareable_resource(db, first, sender_id):
            add(ref := {"kind": "resource", "resource_uuid": first})
        return match.group(0) if ref else ""

    text = re.sub(r"[ \t]{2,}", " ", TOKEN.sub(keep, body)).strip()
    goal = goals.get((scope or {}).get("goal_uuid") or "")
    step = _step(db, goal, (scope or {}).get("step_uuid")) if goal else None
    if goal:
        add({"kind": "step" if step else "plan", "goal_uuid": goal.goal_uuid, **({"step_uuid": step.step_uuid} if step else {}), "scope": True}, goal, step.step_uuid if step else None)
    # A cohort chat is all about its assignment's plan, so only a step needs saying.
    scoped = cohort.tag(db, conversation, "step", scope["goal_uuid"], scope.get("step_uuid")) if in_cohort and scope and scope.get("goal_uuid") and scope.get("step_uuid") else None
    if scoped:
        add({**scoped, "scope": True}, step_uuid=scoped["step_uuid"])
    # A portfolio, or one of its experiences or projects, in a direct chat (see portfolio_talk.py).
    about = portfolio_talk.tag(db, conversation, "step" if (scope or {}).get("step_uuid") else "plan", scope["goal_uuid"], scope.get("step_uuid")) if scope and scope.get("goal_uuid") and not goal and not in_cohort else None
    if about:
        add({**about[0], "scope": True}, uuids=about[1])
    # Everything in a plan's own thread is about that plan, tagged or not, so it counts toward it.
    only = next(iter(goals.values())) if conversation.kind == GOAL and len(goals) == 1 else None
    if only and not any(goal_id == only.id for goal_id, _ in rows):
        rows.append((int(only.id), None))  # type: ignore[arg-type]
    return text, refs, rows


def attach(db: Session, message: ConversationMessage, rows: list[tuple[int | None, str | None]]) -> None:
    for goal_id, step_uuid in rows:
        db.add(ConversationMessageRef(message_id=int(message.id), conversation_id=message.conversation_id, goal_id=goal_id, step_uuid=step_uuid))  # type: ignore[arg-type]
    db.flush()


def _step_status(db: Session, step: GoalStep) -> str:
    progress = db.exec(select(StepProgress.status).where(StepProgress.step_id == step.id)).first()
    return _value(progress) if progress else StepStatus.NOT_STARTED.value


def resolve(db: Session, refs: list[dict] | None, cache: dict, viewer_id: int | None = None) -> list[dict]:
    """Tags as the reader sees them now: current titles, names and states. Gone things drop out.

    A plan from outside the chat shows only to readers it's shared with; others see that it's private.
    """
    resolved: list[dict] = []
    for ref in refs or []:
        kind = ref.get("kind")
        key = f"{kind}:{ref.get('goal_uuid') or ref.get('user_uuid') or ref.get('org_uuid') or ref.get('resource_uuid')}" + (f"/{ref['step_uuid']}" if ref.get("step_uuid") else "")
        if key not in cache:
            found = _resolve_one(db, ref)
            if found and ref.get("outside"):
                goal = db.exec(select(Goal).where(Goal.goal_uuid == ref["goal_uuid"])).first()
                shown = bool(goal and viewer_id and "view_plan" in access.capabilities(db, goal, viewer_id))
                found = {**found, "outside": True} if shown else {"kind": kind, "goal_uuid": ref["goal_uuid"], "title": "Private plan", "hidden": True, "outside": True}
            cache[key] = found
        if cache[key]:
            resolved.append({**cache[key], "key": key, **({"scope": True} if ref.get("scope") else {})})
    return resolved


def _resolve_one(db: Session, ref: dict) -> dict | None:
    kind = ref.get("kind")
    if kind in ("plan", "step") and ref.get("cohort"):
        return cohort.resolve_one(db, ref)
    if kind in ("plan", "step") and ref.get("portfolio"):
        return portfolio_talk.resolve_one(db, ref)
    if kind in ("plan", "step"):
        goal = db.exec(select(Goal).where(Goal.goal_uuid == ref.get("goal_uuid"))).first()
        if not goal:
            return None
        if kind == "plan":
            return {"kind": "plan", "goal_uuid": goal.goal_uuid, "title": goal.title}
        step = _step(db, goal, ref.get("step_uuid"))
        return {"kind": "step", "goal_uuid": goal.goal_uuid, "step_uuid": step.step_uuid, "title": step.title, "plan_title": goal.title,
                "status": _step_status(db, step)} if step else None
    if kind == "user":
        user = db.exec(select(User).where(User.user_uuid == ref.get("user_uuid"))).first()
        summary = people.person(db, user.id) if user else None
        return {"kind": "user", **summary} if summary else None
    if kind == "org":
        org = db.exec(select(Organization).where(Organization.org_uuid == ref.get("org_uuid"))).first()
        summary = org_summary(db, org.id) if org else None
        return {"kind": "org", **summary} if summary else None
    if kind == "resource":
        resource = db.exec(select(Resource).where(Resource.resource_uuid == ref.get("resource_uuid"))).first()
        return {"kind": "resource", "resource_uuid": resource.resource_uuid, "title": resource.title, "url": resource.external_url,
                "resource_type": resource.resource_type, "provider_name": resource.provider_name} if resource else None
    return None


def _shareable_resource(db: Session, resource_uuid: str, sender_id: int | None) -> bool:
    """A resource the sender can see themselves: its org's staff, or in a channel open to them."""
    from src.services.resources import _resource_in_accessible_channel

    resource = db.exec(select(Resource).where(Resource.resource_uuid == resource_uuid)).first()
    return bool(resource and sender_id and _resource_in_accessible_channel(resource, db, PublicUser.model_construct(id=sender_id)))


def plain(db: Session, body: str, refs: list[dict] | None, viewer_id: int | None = None) -> str:
    """A message with its tags written out as their names, for previews."""
    names = {item["key"]: item for item in resolve(db, refs, {}, viewer_id)}

    def name(match: re.Match) -> str:
        kind, first, second = match.groups()
        item = names.get(f"{kind}:{first}" + (f"/{second}" if second else ""))
        if not item:
            return ""
        return f"@{item['name']}" if kind in ("user", "org") else item["title"]

    return TOKEN.sub(name, body)


def mentioned(db: Session, refs: list[dict] | None) -> set[int]:
    uuids = [ref["user_uuid"] for ref in refs or [] if ref.get("kind") == "user"]
    return {int(user_id) for user_id in db.exec(select(User.id).where(col(User.user_uuid).in_(uuids))).all()} if uuids else set()


# Filters


def filtered(query, db: Session, conversation: Conversation, goal_uuid: str | None, step_uuid: str | None):
    """Narrow a chat's messages to the ones about a plan, or one of its steps."""
    if conversation.kind == cohort.COHORT:
        return cohort.filtered(query, db, conversation, goal_uuid, step_uuid)
    if conversation.kind == portfolio_talk.DIRECT and portfolio_talk.find(db, conversation, goal_uuid):
        return portfolio_talk.filtered(query, db, conversation, goal_uuid, step_uuid)
    goal = next((item for item in goals_in(db, conversation) if item.goal_uuid == goal_uuid), None)
    if not goal:
        raise HTTPException(status_code=404, detail="That plan isn't in this chat")
    about = select(ConversationMessageRef.message_id).where(ConversationMessageRef.conversation_id == conversation.id, ConversationMessageRef.goal_id == goal.id)
    if step_uuid:
        return query.where(col(ConversationMessage.id).in_(about.where(ConversationMessageRef.step_uuid == step_uuid)))
    if conversation.kind == GOAL:
        # A plan's own chat is all about it: a reply that tags nothing still belongs.
        return query
    if conversation.kind == portfolio_talk.DIRECT:
        return pairs.about_plan(query, conversation, about)
    return query.where(col(ConversationMessage.id).in_(about))


def _ordered_steps(db: Session, goal: Goal) -> list[GoalStep]:
    stages = {int(stage.id): stage.position for stage in db.exec(select(GoalStage).where(GoalStage.goal_id == goal.id)).all()}  # type: ignore[arg-type]
    steps = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).all()
    return sorted(steps, key=lambda step: (stages.get(int(step.stage_id or 0), -1), step.position, int(step.id)))  # type: ignore[arg-type]


def topic(db: Session, goal: Goal, by_step: dict | None = None, count: int = 0) -> dict:
    """One plan to filter by or tag: its steps, where they stand, and how many messages tag each."""
    today = date.today()
    steps = _ordered_steps(db, goal)
    statuses = {int(step_id): _value(status) for step_id, status in db.exec(
        select(StepProgress.step_id, StepProgress.status).where(col(StepProgress.step_id).in_([step.id for step in steps]))
    ).all()} if steps else {}
    rows = []
    for step in steps:
        status = statuses.get(int(step.id), StepStatus.NOT_STARTED.value)  # type: ignore[arg-type]
        rows.append({"step_uuid": step.step_uuid, "title": step.title, "status": status, "due_date": step.due_date,
                     "behind": bool(step.due_date and step.due_date < today and status not in DONE_STEP_STATUSES),
                     "count": (by_step or {}).get((int(goal.id), step.step_uuid), 0)})  # type: ignore[arg-type]
    return {
        "goal_uuid": goal.goal_uuid, "title": goal.title, "status": _value(goal.status), "source": _value(goal.source), "count": count,
        "progress": {"done": sum(row["status"] in DONE_STEP_STATUSES for row in rows), "total": len(rows),
                     "submitted": sum(row["status"] == StepStatus.SUBMITTED.value for row in rows), "behind": sum(row["behind"] for row in rows)},
        "steps": rows,
    }


def readable_refs(query, db: Session, conversation: Conversation, viewer_id: int | None):
    """Tag counts over only the messages the viewer may read (staff-only ones are left out for everyone else)."""
    if visibility.sees_staff(db, conversation, viewer_id):
        return query
    return query.join(ConversationMessage, ConversationMessage.id == ConversationMessageRef.message_id).where(ConversationMessage.visibility == visibility.ALL)


def topics(db: Session, conversation: Conversation, viewer_id: int | None = None) -> list[dict]:
    """The plans this chat is about, each with its steps, where they stand, and how many messages the viewer can read tag them."""
    if conversation.kind == cohort.COHORT:
        return [item for item in [cohort.topic(db, conversation, viewer_id)] if item]
    shelf = portfolio_talk.topics(db, conversation, viewer_id) if conversation.kind == portfolio_talk.DIRECT else []
    goals = goals_in(db, conversation)
    if not goals:
        return shelf
    by_step = {(int(goal_id), step_uuid): int(count) for goal_id, step_uuid, count in db.exec(readable_refs(
        select(ConversationMessageRef.goal_id, ConversationMessageRef.step_uuid, func.count(func.distinct(ConversationMessageRef.message_id)))
        .where(ConversationMessageRef.conversation_id == conversation.id), db, conversation, viewer_id)
        .group_by(ConversationMessageRef.goal_id, ConversationMessageRef.step_uuid)
    ).all()}
    by_goal = {int(goal_id): int(count) for goal_id, count in db.exec(readable_refs(
        select(ConversationMessageRef.goal_id, func.count(func.distinct(ConversationMessageRef.message_id)))
        .where(ConversationMessageRef.conversation_id == conversation.id), db, conversation, viewer_id).group_by(ConversationMessageRef.goal_id)
    ).all()}
    return [*(topic(db, goal, by_step, by_goal.get(int(goal.id), 0)) for goal in goals), *shelf]  # type: ignore[arg-type]


def goal_chat(db: Session, current_user: PublicUser, goal_uuid: str) -> dict:
    """Where a plan talks, for its chat button: the chat, or nothing yet while nobody else is on it."""
    goal = access.goal_or_404(db, goal_uuid)
    access.require(db, goal, current_user.id, "view_plan")
    conversation = chat_for_goal(db, goal, viewer_id=current_user.id)
    db.commit()
    member = db.exec(select(ConversationMember).where(ConversationMember.conversation_id == conversation.id, ConversationMember.user_id == current_user.id)).first() if conversation else None
    if conversation and not member and conversation.kind == GOAL and rooms.rooms_of(db, goal, current_user.id):
        # An admin reads every plan thread of their organization: they join it as they open it.
        member = rooms.admin_member(db, conversation, goal, int(current_user.id))  # type: ignore[arg-type]
        db.commit()
    topic = next((item for item in topics(db, conversation, current_user.id) if item["goal_uuid"] == goal_uuid), None) if conversation else None
    return {
        "goal_uuid": goal_uuid, "conversation_uuid": conversation.conversation_uuid if member else None,  # type: ignore[union-attr]
        "title": pairs.chat_name(db, conversation, current_user.id) if conversation else None, "can_post": bool(member) and can_post(db, conversation, current_user.id),  # type: ignore[arg-type]
        "counts": {row["step_uuid"]: row["count"] for row in (topic or {}).get("steps", [])}, "count": (topic or {}).get("count", 0),
    }


# Sending


def _bring_in(db: Session, current_user: PublicUser, goal: Goal, target: User, body: str) -> str:
    """Someone tagged who can't see the plan: invite them as a Commenter, or ask the plan's admins to."""
    from src.services.goals import sharing

    granted = access.capabilities(db, goal, current_user.id)
    try:
        if "manage_collaborators" in granted:
            sharing.create_invitation(db, current_user, goal.goal_uuid, PlanInvitationCreate(email=target.email, role_key=INVITE_ROLE))
            return "invited"
        if "request_collaborators" in granted:
            sharing.create_collaborator_request(db, current_user, goal.goal_uuid, PlanCollaboratorRequestCreate(email=target.email, role_key=INVITE_ROLE, message=body[:200]))
            return "requested"
    except HTTPException as error:
        # Already invited or already asked for: the earlier invitation or request still stands.
        if error.status_code == 409:
            return "invited" if "manage_collaborators" in granted else "requested"
        raise
    return "no_access"


def after_send(db: Session, current_user: PublicUser, conversation: Conversation, message: ConversationMessage) -> list[dict]:
    """What tagging people and organizations does: bring in people who can't see the plan, and tell a tagged organization."""
    about_plans = conversation.kind in KINDS or conversation.kind == portfolio_talk.DIRECT
    if not about_plans and not any(ref.get("kind") == "org" for ref in message.refs or []):
        return []
    members = {member.user_id for member in db.exec(select(ConversationMember).where(ConversationMember.conversation_id == conversation.id)).all()}
    goals = {goal.goal_uuid: goal for goal in goals_in(db, conversation)} if about_plans else {}
    tagged = [goals[ref["goal_uuid"]] for ref in message.refs or [] if ref.get("goal_uuid") in goals]
    goal = tagged[0] if tagged else (next(iter(goals.values())) if len(goals) == 1 else None)
    outcomes = []
    staff_only = message.visibility == visibility.STAFF
    for ref in message.refs or []:
        if ref.get("kind") == "user":
            user = db.exec(select(User).where(User.user_uuid == ref["user_uuid"])).first()
            if not user or user.id == current_user.id:
                continue
            if staff_only:
                # A staff-only message reaches staff alone: nobody else is told or brought in.
                outcomes.append({"user": people.person(db, user.id), "status": "notified" if visibility.sees_staff(db, conversation, user.id) else "staff_only"})
                continue
            status = "notified" if user.id in members else _bring_in(db, current_user, goal, user, message.body) if goal else "not_here"
            outcomes.append({"user": people.person(db, user.id), "status": status})
        elif ref.get("kind") == "org" and not staff_only:
            _tell_org(db, current_user, conversation, message, ref["org_uuid"])
    return outcomes


def _tell_org(db: Session, current_user: PublicUser, conversation: Conversation, message: ConversationMessage, org_uuid: str) -> None:
    """A learner tagging one of their organizations in another chat shares that message into their chat with it."""
    org = db.exec(select(Organization).where(Organization.org_uuid == org_uuid)).first()
    target = school_chats.find(db, int(org.id), current_user.id) if org else None  # type: ignore[arg-type]
    if org and not target and roles.org_role(db, int(org.id), current_user.id) == "learner":  # type: ignore[arg-type]
        # Plans talk in their own threads now, so the chat with the organization starts the first time it's needed.
        target = school_chats.school_chat(db, int(org.id), current_user.id)  # type: ignore[arg-type]
    if not target or target.id == conversation.id or not db.exec(select(ConversationMember).where(
        ConversationMember.conversation_id == target.id, ConversationMember.user_id == current_user.id,
    )).first():
        return
    where = conversation.title or ", ".join(item["name"] for item in (people.person(db, member.user_id) for member in db.exec(
        select(ConversationMember).where(ConversationMember.conversation_id == conversation.id, ConversationMember.user_id != current_user.id)
    ).all()) if item)
    card = {"type": ORG_MENTION, "from_chat": where, "excerpt": plain(db, message.body, message.refs)[:280]}
    chats.post(db, target, current_user.id, f"Tagged {org.name} in a chat with {where}" if where else f"Tagged {org.name}", kind="card", card=card)  # type: ignore[union-attr]
