"""A plan thread's rooms: who reads each one, from when, and keeping every message to its room's readers.

Every plan with someone besides its learner has one plan thread (a ``goal`` conversation keyed
``goal:<goal_id>``). Its messages sit in rooms, stored on ``ConversationMessage.visibility``:

- Main thread (``all``): the learner, staff on the plan and helpers staff approved (CN-32, CN-42).
- My team (``team``): the learner and the team members they gave this plan to (CN-32, CN-53). Staff
  never read it (CN-33), even a staff member the learner put on their team.
- Staff notes (``staff``): staff on the plan and the organization's admins (CN-111). Never the
  learner or their team (CN-112).

Readers are worked out from where the plan stands now, so turning access off takes effect at once
(CN-54). Each member also keeps, per room, when they could first read it (``room_since``): a
message shows only if it was sent after that, so access given later never shows earlier messages
(CN-05). The learner and the organization's admins read their rooms from the start.
"""

from __future__ import annotations

from sqlalchemy import and_, false, or_
from sqlmodel import Session, col, select

from src.db.conversations import Conversation, ConversationMember, ConversationMessage
from src.db.goal_sharing import PlanCollaborator
from src.db.goals import Goal, GoalAssignment, GoalOwnership, GoalSource
from src.services.goals.sharing_roles import _stamp

MAIN, TEAM, STAFF = "all", "team", "staff"
ROOMS = (MAIN, TEAM, STAFF)
# What each room is called, in the interface's words.
NAMES = {MAIN: "Main thread", TEAM: "My team", STAFF: "Staff notes"}
GOAL = "goal"
# Threads whose every line is from one room, so a list never names it: a team thread or direct chat, and the all-staff room.
ONE_ROOM_KINDS = ("team", "direct", "staff")


def room_label(conversation_kind: str | None, room: str | None) -> str | None:
    """Which room a line in a thread list came from, when it isn't the Main thread (CN-16): My team, Staff notes on a plan, Staff only elsewhere."""
    if not room or room == MAIN or conversation_kind in ONE_ROOM_KINDS:
        return None
    if room == TEAM:
        return NAMES[TEAM]
    if room == STAFF:
        return NAMES[STAFF] if conversation_kind == GOAL else "Staff only"
    return None
ORG_SOURCES = (GoalSource.ASSIGNMENT.value, GoalSource.JOINED.value)


def _value(item) -> str:
    return getattr(item, "value", item)


def external(goal: Goal) -> bool:
    """A plan an organization gave the learner: assigned to them, or one of its plans they joined."""
    return _value(goal.ownership) == GoalOwnership.EXTERNAL.value and _value(goal.source) in ORG_SOURCES and bool(goal.org_id and goal.subject_user_id)


def learner_of(goal: Goal) -> int:
    return int(goal.subject_user_id or goal.owner_user_id)


def goal_of(db: Session, conversation: Conversation | None) -> Goal | None:
    """The plan a plan thread is about."""
    key = (conversation.direct_key or "") if conversation else ""
    if not conversation or conversation.kind != GOAL or not key.startswith("goal:"):
        return None
    return db.get(Goal, int(key.split(":")[1]))


# Who's on the plan


def _collaborators(db: Session, goal: Goal) -> list[PlanCollaborator]:
    return list(db.exec(select(PlanCollaborator).where(PlanCollaborator.goal_id == goal.id, PlanCollaborator.active == True)).all())  # noqa: E712


def staff_on(db: Session, goal: Goal) -> set[int]:
    """Staff on an organization's plan: its learner's group staff, the assignment's staff, and staff the plan was shared with."""
    from src.services.school import chats as school_chats, roles

    if not external(goal):
        return set()
    org_id, learner = int(goal.org_id), learner_of(goal)  # type: ignore[arg-type]
    staff = roles.staff_ids(db, org_id)
    ids = {int(row.user_id) for row in school_chats.team(db, org_id, learner)}
    assignment = db.get(GoalAssignment, goal.assignment_id) if goal.assignment_id else None
    if assignment:
        from src.services.connect import cohort

        ids |= cohort.staff_ids(db, assignment)
    ids |= {int(row.user_id) for row in _collaborators(db, goal)}
    if goal.owner_user_id:
        ids.add(int(goal.owner_user_id))
    return (ids & staff) - {learner}


def admins_of(db: Session, goal: Goal) -> set[int]:
    from src.services.school import roles

    if not external(goal):
        return set()
    org_id = int(goal.org_id)  # type: ignore[arg-type]
    return {user_id for user_id in roles.staff_ids(db, org_id) if roles.org_role(db, org_id, user_id) == "admin"}


def readers(db: Session, goal: Goal) -> dict[int, set[str]]:
    """Who reads which room of a plan's thread, now."""
    from src.services.school import roles

    learner = learner_of(goal)
    out: dict[int, set[str]] = {learner: {MAIN, TEAM}}
    staff = staff_on(db, goal)
    org_staff = roles.staff_ids(db, int(goal.org_id)) if external(goal) else set()
    for user_id in staff:
        out.setdefault(user_id, set()).update({MAIN, STAFF})
    for row in _collaborators(db, goal):
        user_id = int(row.user_id)
        if user_id == learner or user_id in org_staff:
            continue
        # A helper staff approved reads the Main thread; everyone else the learner gave the plan to reads My team.
        rooms = {MAIN, TEAM} if row.in_main and external(goal) else {TEAM}
        out.setdefault(user_id, set()).update(rooms)
    return out


def room_people(db: Session, goal: Goal) -> dict[str, list[int]]:
    """Each room's readers, admins left out unless they're on the plan."""
    by_room: dict[str, list[int]] = {room: [] for room in ROOMS}
    for user_id, rooms in sorted(readers(db, goal).items()):
        for room in rooms:
            by_room[room].append(user_id)
    return by_room


def rooms_of(db: Session, goal: Goal, user_id: int | None) -> set[str]:
    """The rooms of a plan's thread this person reads now. Admins read Main and Staff notes on every plan of their organization."""
    if not user_id:
        return set()
    rooms = set(readers(db, goal).get(int(user_id), set()))
    if int(user_id) in admins_of(db, goal):
        rooms |= {MAIN, STAFF}
    return rooms


# Members and when they could first read each room


def sync(db: Session, conversation: Conversation, goal: Goal, from_start: bool = False) -> None:
    """Bring a plan thread's members up to date: who reads which room, and since when (flushed).

    ``from_start`` is for moving older talk in: everyone on the plan now could read it then, so they keep it.
    """
    now = _stamp()
    wanted = readers(db, goal)
    learner = learner_of(goal)
    current = {member.user_id: member for member in db.exec(select(ConversationMember).where(ConversationMember.conversation_id == conversation.id)).all()}
    admins = admins_of(db, goal)
    for user_id, rooms in wanted.items():
        member = current.get(user_id)
        since = dict((member.room_since or {}) if member else {})
        before = dict(since)
        for room in rooms:
            if from_start or room not in since:
                # The learner reads their own thread from the start; anyone else from when they got the room.
                since[room] = None if user_id == learner or from_start else now
        for room in list(since):
            if room not in rooms and not (user_id in admins and room in (MAIN, STAFF)):
                since.pop(room)
        if not member:
            db.add(ConversationMember(conversation_id=int(conversation.id), user_id=user_id, status="active", room_since=since, creation_date=now, update_date=now))  # type: ignore[arg-type]
        elif since != before:
            member.room_since, member.update_date = since, now
            db.add(member)
    for user_id, member in current.items():
        if user_id in wanted:
            continue
        if user_id in admins:
            kept = {room: when for room, when in (member.room_since or {}).items() if room in (MAIN, STAFF)}
            if kept != (member.room_since or {}):
                member.room_since = kept
                db.add(member)
            continue
        db.delete(member)
    db.flush()


def admin_member(db: Session, conversation: Conversation, goal: Goal, user_id: int) -> ConversationMember | None:
    """An admin opening a plan thread they aren't on: they read Main and Staff notes, from the start, since they can read every plan."""
    if user_id not in admins_of(db, goal):
        return None
    now = _stamp()
    member = ConversationMember(conversation_id=int(conversation.id), user_id=user_id, status="active", room_since={MAIN: None, STAFF: None},  # type: ignore[arg-type]
                                creation_date=now, update_date=now)
    db.add(member)
    db.flush()
    return member


def since_of(db: Session, conversation: Conversation, goal: Goal, user_id: int | None) -> dict[str, str | None]:
    """The rooms this person reads now, each with the time they could first read it (None: from the start)."""
    rooms = rooms_of(db, goal, user_id)
    if not rooms:
        return {}
    member = db.exec(select(ConversationMember).where(ConversationMember.conversation_id == conversation.id, ConversationMember.user_id == user_id)).first()
    stored = (member.room_since if member else None) or {}
    learner = learner_of(goal)
    admin = user_id in admins_of(db, goal)
    out: dict[str, str | None] = {}
    for room in rooms:
        if user_id == learner or (admin and room in (MAIN, STAFF)):
            out[room] = None
        elif member and member.room_since is None:
            # Joined before rooms existed: they keep what they could read then.
            out[room] = None
        elif room in stored:
            out[room] = stored[room]
        else:
            # Readable now but not yet synced: only what's sent from now on.
            out[room] = _stamp()
    return out


def narrow(query, db: Session, conversation: Conversation, goal: Goal, user_id: int | None, room: str | None = None):
    """A message query narrowed to the rooms this person reads, each from when they could (and to one room, when asked)."""
    if user_id is None:
        # No reader: what the Main thread holds (for the app's own bookkeeping, such as gathering progress cards).
        return query.where(ConversationMessage.visibility == (room or MAIN))
    since = since_of(db, conversation, goal, user_id)
    if room:
        since = {key: value for key, value in since.items() if key == room}
    if not since:
        return query.where(false())
    clauses = [and_(ConversationMessage.visibility == key, ConversationMessage.creation_date >= when) if when else ConversationMessage.visibility == key
               for key, when in since.items()]
    return query.where(or_(*clauses))


def can_read(db: Session, conversation: Conversation, user_id: int | None, room: str) -> bool:
    goal = goal_of(db, conversation)
    return bool(goal and room in rooms_of(db, goal, user_id))


def threads_of(db: Session, user_id: int) -> list[int]:
    """Plan threads this person is a member of."""
    return [int(item) for item in db.exec(select(Conversation.id).join(ConversationMember, ConversationMember.conversation_id == Conversation.id).where(
        ConversationMember.user_id == user_id, Conversation.kind == GOAL, col(Conversation.direct_key).like("goal:%"),
    )).all()]
