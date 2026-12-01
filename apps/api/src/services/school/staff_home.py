"""A staff member's Connect home (TH-8): their staff threads, their assignments, then their recent threads.

- CN-80: the home leads with the staff threads, then the viewer's assignments, then their recent threads.
- CN-81: each assignment shows its plan, its group or learner, progress, hand-ins waiting for review,
  learners late, open questions, and learners done out of the total.
- CN-82: recent threads are ordered by when the viewer last acted in them: wrote in the thread, opened
  it (read it), or reviewed one of the learner's steps.
- CN-83/84: the Threads list groups threads into Assignments, Staff (All staff and staff groups) and
  Organization, each with its review, question and past-due counts.
"""

from __future__ import annotations

from sqlalchemy import func
from sqlmodel import Session, col, select

from src.db.conversations import Conversation, ConversationMember, ConversationMessage
from src.db.goals import AssignmentStatus, Goal, GoalAssignment, GoalStep, GoalTemplate, StepProgress
from src.db.usergroup_user import UserGroupUser
from src.db.usergroups import UserGroup
from src.db.users import PublicUser
from src.security.org_auth import is_org_owner_admin
from src.services.connect import chats, cohort, people, workspace
from src.services.goals import assignment_status
from src.services.goals.assignment_views import _plan, _target
from src.services.school import chats as school_chats, feed, group_chats, roles, threads

RECENT = 10


def _value(item) -> str:
    return getattr(item, "value", item)


# Assignments -------------------------------------------------------------------------------

def mine(db: Session, viewer: int, org_id: int) -> list[GoalAssignment]:
    """The active assignments the viewer runs (is staff on), newest first. An admin who runs none sees every active one."""
    rows = db.exec(select(GoalAssignment).where(GoalAssignment.org_id == org_id, GoalAssignment.status == AssignmentStatus.ACTIVE.value)
                   .order_by(col(GoalAssignment.id).desc())).all()
    own = [row for row in rows if viewer in (row.staff_user_ids or [])]
    return own if own or not is_org_owner_admin(viewer, org_id, db) else list(rows)


def _thread_of(db: Session, assignment: GoalAssignment) -> dict:
    """Where an assignment talks: its group's thread on the plan, or its one learner's thread on their plan."""
    if assignment.usergroup_id:
        return {"kind": "group", "group_id": assignment.usergroup_id, "plan": assignment.assignment_uuid}
    goal = db.exec(select(Goal).where(Goal.assignment_id == assignment.id, col(Goal.subject_user_id).is_not(None))).first()
    if goal:
        return {"kind": "person", "user_id": goal.subject_user_id, "plan": goal.goal_uuid}
    return {"kind": "person", "user_id": assignment.user_id} if assignment.user_id else {"kind": "none"}


def assignment_card(db: Session, assignment: GoalAssignment, viewer: int) -> dict:
    """CN-81: what one assignment needs from staff and how far its learners are."""
    board = assignment_status.board(db, assignment, viewer)
    finished = sum(1 for learner in board.learners if learner.cells and all(cell == "done" for cell in learner.cells.values()))
    needs = board.needs()
    return {
        "assignment_uuid": assignment.assignment_uuid, "plan": _plan(db, assignment), "target": _target(db, assignment),
        "learner_count": len(board.learners), "counts": board.counts(),
        "needs": {"review": needs["review"], "late": needs["behind"], "questions": needs["questions"]},
        "done": finished, "total": len(board.learners), "thread": _thread_of(db, assignment),
    }


# Recent threads ----------------------------------------------------------------------------

def _latest(*values: str | None) -> str | None:
    found = [value for value in values if value]
    return max(found) if found else None


def _target_of(db: Session, conversation: Conversation, org_id: int) -> tuple[str, dict] | None:
    """The thread a conversation lives in on the Threads page, keyed, or None when it isn't a staff thread here."""
    key = conversation.direct_key or ""
    if conversation.kind == threads.STAFF_ROOM:
        return threads.STAFF_ROOM, {"kind": "staff_room"}
    if conversation.kind == group_chats.GROUP and key.startswith("group:"):
        return f"group:{key.split(':')[1]}", {"kind": "group", "group_id": int(key.split(":")[1])}
    if conversation.kind == school_chats.SCHOOL and key.startswith(f"school:{org_id}:"):
        student = int(key.split(":")[2])
        return f"person:{student}", {"kind": "person", "user_id": student}
    if conversation.kind == workspace.GOAL and key.startswith("goal:"):
        goal = db.get(Goal, int(key.split(":")[1]))
        if goal and goal.org_id == org_id and goal.subject_user_id:
            return f"person:{goal.subject_user_id}:{goal.goal_uuid}", {"kind": "person", "user_id": goal.subject_user_id, "plan": goal.goal_uuid}
        return None
    if conversation.kind == cohort.COHORT and conversation.assignment_id:
        assignment = db.get(GoalAssignment, conversation.assignment_id)
        if not assignment or assignment.org_id != org_id:
            return None
        thread = _thread_of(db, assignment)
        if thread["kind"] == "group":
            return f"group:{assignment.usergroup_id}:{assignment.assignment_uuid}", thread
        if thread["kind"] == "person":
            return f"person:{thread['user_id']}:{thread.get('plan') or ''}", thread
    return None


def _title(db: Session, target: dict, conversation: Conversation | None) -> tuple[str, str]:
    """A recent thread's name and the line under it."""
    if target["kind"] == "staff_room":
        return threads.STAFF_ROOM_TITLE, "Staff"
    if target["kind"] == "group":
        group = db.get(UserGroup, target["group_id"])
        name = group.name if group else "Group"
        if target.get("plan"):
            assignment = db.exec(select(GoalAssignment).where(GoalAssignment.assignment_uuid == target["plan"])).first()
            template = db.get(GoalTemplate, assignment.template_id) if assignment else None
            return f"{template.title if template else 'Plan'} · {name}", "Group thread"
        return name, "Group"
    person = people.person(db, target["user_id"]) or {}
    name = person.get("name") or "Someone"
    plan = target.get("plan") or target.get("assignment")
    if plan:
        goal = db.exec(select(Goal).where(Goal.goal_uuid == plan)).first()
        if not goal:
            assignment = db.exec(select(GoalAssignment).where(GoalAssignment.assignment_uuid == plan)).first()
            template = db.get(GoalTemplate, assignment.template_id) if assignment else None
            return f"{template.title if template else 'Plan'} · {name}", "Plan thread"
        return f"{goal.title} · {name}", "Plan thread"
    return name, "Their thread"


def acted(db: Session, viewer: int, org_id: int) -> dict[str, dict]:
    """CN-82: each staff thread the viewer acted in, with when they last did (wrote, read, or reviewed a learner's step)."""
    found: dict[str, dict] = {}

    def keep(key: str, target: dict, at: str | None, conversation: Conversation | None, member: ConversationMember | None) -> None:
        if not at:
            return
        entry = found.get(key)
        if not entry or at > entry["at"]:
            found[key] = {"key": key, "target": target, "at": at, "conversation": conversation or (entry or {}).get("conversation"),
                          "member": member or (entry or {}).get("member")}
        elif conversation and not entry.get("conversation"):
            entry["conversation"], entry["member"] = conversation, member

    wrote = select(ConversationMessage.conversation_id, func.max(ConversationMessage.creation_date).label("at")).where(
        ConversationMessage.sender_user_id == viewer).group_by(ConversationMessage.conversation_id).subquery()
    rows = db.exec(select(Conversation, ConversationMember, wrote.c.at).join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
                   .outerjoin(wrote, wrote.c.conversation_id == Conversation.id)
                   .where(ConversationMember.user_id == viewer, ConversationMember.status == "active",
                          col(Conversation.kind).in_([threads.STAFF_ROOM, group_chats.GROUP, school_chats.SCHOOL, workspace.GOAL, cohort.COHORT]))).all()
    for conversation, member, wrote_at in rows:
        if conversation.org_id not in (None, org_id):
            continue
        place = _target_of(db, conversation, org_id)
        if place:
            keep(place[0], place[1], _latest(member.last_read_at, wrote_at), conversation, member)
    # Reviewing a learner's step brings that plan's thread up too.
    reviewed = db.exec(select(Goal, func.max(StepProgress.update_date)).join(GoalStep, GoalStep.goal_id == Goal.id).join(StepProgress, StepProgress.step_id == GoalStep.id)
                       .where(Goal.org_id == org_id, StepProgress.updated_by_user_id == viewer, Goal.subject_user_id != viewer, col(Goal.subject_user_id).is_not(None))
                       .group_by(Goal.id)).all()
    for goal, at in reviewed:
        conversation = workspace.chat_for_goal(db, goal, create=False)
        member = db.exec(select(ConversationMember).where(ConversationMember.conversation_id == conversation.id, ConversationMember.user_id == viewer)).first() if conversation else None
        keep(f"person:{goal.subject_user_id}:{goal.goal_uuid}", {"kind": "person", "user_id": goal.subject_user_id, "plan": goal.goal_uuid}, at, conversation, member)
    return found


def recent(db: Session, viewer: int, org_id: int, limit: int = RECENT) -> list[dict]:
    """The threads the viewer most recently acted in, newest first (CN-82)."""
    rows = sorted(acted(db, viewer, org_id).values(), key=lambda entry: entry["at"], reverse=True)[:limit]
    result = []
    for entry in rows:
        conversation, member = entry["conversation"], entry["member"]
        last = chats._last(db, conversation, viewer) if conversation else None
        title, sub = _title(db, entry["target"], conversation)
        result.append({"key": entry["key"], "target": entry["target"], "title": title, "sub": sub, "acted_at": entry["at"],
                       "at": conversation.last_message_at if conversation else entry["at"],
                       "preview": feed._last_line(chats._message_dict(db, last, viewer), True, conversation.kind) if last else "",
                       "unread": chats._unread(db, conversation, member) if conversation and member else 0})
    return result


# Staff threads -----------------------------------------------------------------------------

def staff_groups(db: Session, viewer: int, org_id: int) -> list[dict]:
    """CN-84: the viewer's groups made only of staff, as thread rows under Staff."""
    staff = roles.staff_ids(db, org_id)
    members: dict[int, set[int]] = {}
    for group_id, user_id in db.exec(select(UserGroupUser.usergroup_id, UserGroupUser.user_id).where(UserGroupUser.org_id == org_id)).all():
        members.setdefault(int(group_id), set()).add(int(user_id))
    rows = []
    for group in db.exec(select(UserGroup).where(UserGroup.org_id == org_id).order_by(col(UserGroup.name))).all():
        inside = members.get(int(group.id), set())  # type: ignore[arg-type]
        if not inside or not inside <= staff or viewer not in inside:
            continue
        conversation = group_chats.find(db, int(group.id))  # type: ignore[arg-type]
        member = db.exec(select(ConversationMember).where(ConversationMember.conversation_id == conversation.id, ConversationMember.user_id == viewer)).first() if conversation else None
        last = chats._last(db, conversation, viewer) if conversation else None
        rows.append({"key": f"group:{group.id}", "kind": "staff_group", "title": group.name, "group_id": group.id, "people": len(inside),
                     "at": conversation.last_message_at if conversation else None, "unread": chats._unread(db, conversation, member) if member else 0,
                     "preview": feed._last_line(chats._message_dict(db, last, viewer), True, conversation.kind) if last else f"Staff · {len(inside)} people"})
    return rows


def home(db: Session, current_user: PublicUser, org_id: int) -> dict:
    """CN-80: the staff member's Connect home, in order: staff threads, their assignments, their recent threads, and the organization."""
    roles.require_staff(db, current_user.id, org_id)
    viewer = int(current_user.id)  # type: ignore[arg-type]
    pinned = threads.pinned(db, current_user, org_id)
    room = next(row for row in pinned if row["kind"] == threads.STAFF_ROOM)
    org = next(row for row in pinned if row["kind"] == threads.ORG)
    staff_rows = [room, *staff_groups(db, viewer, org_id)]
    newest = max((row for row in staff_rows if row.get("at")), key=lambda row: row["at"], default=None)
    result = {
        "staff": {"threads": staff_rows, "new": sum(1 for row in staff_rows if row.get("unread")), "latest": newest["preview"] if newest else "",
                  "people": threads._people(db, sorted(roles.staff_ids(db, org_id))[:5], viewer)},
        "assignments": [assignment_card(db, assignment, viewer) for assignment in mine(db, viewer, org_id)],
        "recent": recent(db, viewer, org_id),
        "org": org,
    }
    db.commit()
    return result


def opened(db: Session, current_user: PublicUser, org_id: int, user_id: int, goal_uuid: str) -> dict:
    """CN-82: opening a learner's plan thread from staff Connect counts as acting in it, so it comes to the top of Recent threads."""
    from fastapi import HTTPException

    from src.services.connect import rooms
    from src.services.goals.sharing_roles import _stamp

    roles.require_staff(db, current_user.id, org_id)
    viewer = int(current_user.id)  # type: ignore[arg-type]
    goal = db.exec(select(Goal).where(Goal.goal_uuid == goal_uuid, Goal.org_id == org_id, Goal.subject_user_id == user_id)).first()
    conversation = workspace.chat_for_goal(db, goal) if goal and rooms.rooms_of(db, goal, viewer) else None
    if not goal or not conversation:
        raise HTTPException(status_code=404, detail="Plan thread not found")
    member = db.exec(select(ConversationMember).where(ConversationMember.conversation_id == conversation.id, ConversationMember.user_id == viewer)).first() \
        or rooms.admin_member(db, conversation, goal, viewer)
    if not member:
        raise HTTPException(status_code=404, detail="Plan thread not found")
    member.last_read_at = max(filter(None, [member.last_read_at, _stamp()]))
    db.add(member)
    db.commit()
    return {"acted_at": member.last_read_at}
