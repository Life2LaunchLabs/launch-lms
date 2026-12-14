"""Connect's home for a learner (TH-1): their team, their organizations, their threads, and each thread's context.

Every thread belongs to something (CN-02): a plan (one learner's, or a group's assignment), a group, the
organization's inbox for one learner, or the learner's team. ``context`` names it for any conversation,
so the home, All threads, an organization's page and a person's page all describe threads the same way.

Recent threads is the learner's inbox (CN-12): the threads they're on, newest activity first, each with
its context, its latest line the viewer may read and whether it's unread. All threads can be narrowed to
one room (CN-20): Main thread, My team or (staff) Staff only; Coach is Coach's own rooms, on the web.
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlmodel import Session, col, func, select

from src.db.conversations import Conversation, ConversationMember, ConversationMessage
from src.db.goals import Goal, GoalAssignment, GoalOwnership, GoalStatus, GoalTemplate
from src.db.goal_sharing import PlanCollaborator
from src.db.organizations import Organization
from src.db.portfolio import Portfolio
from src.db.portfolio_people import PortfolioPerson
from src.db.user_organizations import UserOrganization
from src.db.usergroups import UserGroup
from src.db.users import PublicUser, User
from src.services.connect import chats, people, rooms, visibility
from src.services.goals.sharing_roles import org_summary
from src.services.school import chats as school_chats, roles

# Rooms a thread list can be narrowed to (CN-20). Coach isn't a conversation room: the web shows Coach's rooms.
MAIN, TEAM, STAFF = "main", "team", "staff"
ROOM_FILTERS = (MAIN, TEAM, STAFF)
# Which stored visibility each room reads, per kind of conversation.
_VISIBILITY = {MAIN: visibility.ALL, TEAM: visibility.TEAM, STAFF: visibility.STAFF}
HIDDEN_GOALS = (GoalStatus.DRAFT.value, GoalStatus.ARCHIVED.value)
RECENT = 6


def _value(item) -> str:
    return getattr(item, "value", item)


def _org_name(db: Session, org_id: int | None) -> str | None:
    org = db.get(Organization, org_id) if org_id else None
    return org.name if org else None


def context(db: Session, conversation: Conversation, viewer_id: int) -> dict:
    """What a thread is about (CN-02): its kind, its title and the line under it."""
    kind = conversation.kind
    org = _org_name(db, conversation.org_id)
    if kind == rooms.GOAL:
        goal = rooms.goal_of(db, conversation)
        if goal:
            owner = rooms.learner_of(goal)
            whose = org or ("Your plan" if owner == viewer_id else f"{(people.person(db, owner) or {}).get('name', 'Their')}’s plan")
            return {"kind": "plan", "title": goal.title, "line": whose, "goal_uuid": goal.goal_uuid, "org": org_summary(db, goal.org_id) if rooms.external(goal) else None}
    if kind == "cohort" and conversation.assignment_id:
        assignment = db.get(GoalAssignment, conversation.assignment_id)
        template = db.get(GoalTemplate, assignment.template_id) if assignment else None
        group = db.get(UserGroup, assignment.usergroup_id) if assignment and assignment.usergroup_id else None
        line = " · ".join(part for part in (org, group.name if group else None) if part)
        return {"kind": "group_plan", "title": template.title if template else (conversation.title or "Group plan"), "line": line,
                "assignment_uuid": assignment.assignment_uuid if assignment else None, "org": org_summary(db, conversation.org_id)}
    if kind == "group":
        return {"kind": "group", "title": conversation.title or "Group", "line": " · ".join(part for part in (org, "Announcements") if part), "org": org_summary(db, conversation.org_id)}
    if kind == "school":
        return {"kind": "inbox", "title": org or conversation.title or "Inbox", "line": " · ".join(part for part in (org, "Inbox") if part), "org": org_summary(db, conversation.org_id)}
    if kind == "staff":
        return {"kind": "staff", "title": conversation.title or "All staff", "line": org or "", "org": org_summary(db, conversation.org_id)}
    if kind == "team":
        from src.services.connect import team_thread

        learner = team_thread.learner_of(conversation)
        whose = people.person(db, learner) if learner != viewer_id else None
        others = [(people.person(db, user_id) or {}).get("name") for user_id in [learner, *team_thread.member_ids(db, learner)] if user_id != viewer_id]
        line = ", ".join(name for name in others if name)
        return {"kind": "team", "title": f"{whose['name']}’s team" if whose else "Your team", "line": line, "person": whose, "org": None}
    # A direct chat is with someone on the learner's team (staff and learners never have one: CN-03, CN-04).
    others = [member.user_id for member in chats._members(db, conversation) if member.user_id != viewer_id]
    other = people.person(db, others[0]) if others else None
    return {"kind": "team", "title": (other or {}).get("name") or conversation.title or "Chat", "line": "Your team", "person": other, "org": None}


def _room_query(query, db: Session, conversation: Conversation, viewer_id: int, room: str | None, direct_room: str = TEAM):
    """Messages the viewer may read, and only one room's when narrowed."""
    query = visibility.for_viewer(query, db, conversation, viewer_id)
    if room is None:
        return query
    if conversation.kind in ("direct", "team"):
        # A one-to-one chat with someone on the learner's team is team talk; staff have no My team, so theirs are in Main thread.
        return query if room == direct_room else query.where(False)
    return query.where(ConversationMessage.visibility == _VISIBILITY[room])


def _staff_anywhere(db: Session, user_id: int) -> bool:
    """Staff choose Main thread, Staff only or Coach (CN-20): with no My team, their own chats sit in Main thread."""
    org_ids = db.exec(select(UserOrganization.org_id).where(UserOrganization.user_id == user_id)).all()
    return any(roles.is_staff(db, int(org_id), user_id) for org_id in org_ids)


def thread_row(db: Session, conversation: Conversation, member: ConversationMember, viewer_id: int, room: str | None = None, direct_room: str = TEAM) -> dict | None:
    """One thread for a list (the D-2 context thread row): context, latest line, time and unread. None when the room has nothing."""
    latest_query = _room_query(select(ConversationMessage).where(ConversationMessage.conversation_id == conversation.id), db, conversation, viewer_id, room, direct_room)
    latest = db.exec(latest_query.order_by(col(ConversationMessage.update_date).desc(), col(ConversationMessage.id).desc())).first()
    if room is not None and not latest:
        return None
    unread_query = select(func.count()).select_from(ConversationMessage).where(
        ConversationMessage.conversation_id == conversation.id, col(ConversationMessage.sender_user_id).is_distinct_from(viewer_id),
    )
    if member.last_read_at:
        unread_query = unread_query.where(ConversationMessage.update_date > member.last_read_at)
    unread = int(db.exec(_room_query(unread_query, db, conversation, viewer_id, room, direct_room)).one()) if member.status == "active" else 0
    sender = people.person(db, latest.sender_user_id) if latest and latest.sender_user_id else None
    return {
        "conversation_uuid": conversation.conversation_uuid, "context": context(db, conversation, viewer_id),
        "latest": {"who": "You" if latest.sender_user_id == viewer_id else (sender or {}).get("name"), "text": chats._message_dict(db, latest, viewer_id)["preview"] or "", "room": latest.visibility,
                   # CN-16: a line from a room other than the Main thread says which room it came from.
                   "room_name": rooms.room_label(conversation.kind, latest.visibility)} if latest else None,
        "time": latest.update_date if latest else conversation.last_message_at, "unread": unread, "status": member.status,
    }


def _my_threads(db: Session, user_id: int) -> list[tuple[Conversation, ConversationMember]]:
    return list(db.exec(select(Conversation, ConversationMember).join(ConversationMember, ConversationMember.conversation_id == Conversation.id).where(
        ConversationMember.user_id == user_id, col(ConversationMember.status).in_(chats.LISTED), col(Conversation.last_message_at).is_not(None),
    ).order_by(col(Conversation.last_message_at).desc())).all())


def threads(db: Session, current_user: PublicUser, room: str | None = None, org_uuid: str | None = None) -> dict:
    """All the viewer's threads, newest first (CN-12), narrowed to one room (CN-20) or one organization (CN-13)."""
    if room is not None and room not in ROOM_FILTERS:
        raise HTTPException(status_code=422, detail="Room is main, team or staff")
    org_id = None
    if org_uuid:
        org = db.exec(select(Organization).where(Organization.org_uuid == org_uuid)).first()
        if not org:
            raise HTTPException(status_code=404, detail="Organization not found")
        org_id = int(org.id)  # type: ignore[arg-type]
    user_id = int(current_user.id)  # type: ignore[arg-type]
    staff = _staff_anywhere(db, user_id)
    direct_room = MAIN if staff else TEAM
    rows = []
    for conversation, member in _my_threads(db, user_id):
        if org_id is not None and conversation.org_id != org_id:
            continue
        row = thread_row(db, conversation, member, user_id, room, direct_room)
        if row:
            rows.append(row)
    # `staff` decides the room choice (CN-20) wherever All threads opens, the main site included.
    return {"room": room or MAIN, "staff": staff, "threads": rows, "unread": sum(row["unread"] for row in rows)}


# Home


def team(db: Session, user_id: int) -> list[dict]:
    """The people the learner brought onto their team (Your team, from My people)."""
    portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == user_id)).first()
    if not portfolio:
        return []
    ids = db.exec(select(PortfolioPerson.user_id).where(PortfolioPerson.portfolio_id == portfolio.id, PortfolioPerson.status == "active").order_by(col(PortfolioPerson.id))).all()
    return [summary for summary in (people.person(db, int(item)) for item in ids if not people.blocked(db, user_id, int(item))) if summary]


def _plans_from(db: Session, org_id: int, user_id: int) -> list[Goal]:
    return list(db.exec(select(Goal).where(
        Goal.org_id == org_id, Goal.subject_user_id == user_id, Goal.ownership == GoalOwnership.EXTERNAL.value, col(Goal.status).not_in(HIDDEN_GOALS),
    )).all())


def organizations(db: Session, user_id: int, rows: list[dict] | None = None) -> list[dict]:
    """The organizations the learner is in or helps on a plan with, each with its plans and what's new."""
    member_of = [int(org_id) for org_id in db.exec(select(UserOrganization.org_id).where(UserOrganization.user_id == user_id).order_by(col(UserOrganization.id))).all()]
    helping = [int(org_id) for org_id in db.exec(select(Goal.org_id).join(PlanCollaborator, PlanCollaborator.goal_id == Goal.id).where(
        PlanCollaborator.user_id == user_id, PlanCollaborator.active == True, Goal.ownership == GoalOwnership.EXTERNAL.value,  # noqa: E712
    )).all() if org_id]
    unread_by_org: dict[str, int] = {}
    for row in rows or []:
        org = (row["context"] or {}).get("org")
        if org:
            unread_by_org[org["org_uuid"]] = unread_by_org.get(org["org_uuid"], 0) + row["unread"]
    from src.services.connect import topics

    platform = topics.platform_org(db)
    staff_somewhere = any(roles.org_role(db, org_id, user_id) in roles.STAFF_ROLES for org_id in member_of)
    # CN-11: Life2Launch is always there for a learner, even one with no organization.
    listed = [*member_of, *helping, *([int(platform.id)] if platform and not staff_somewhere else [])]  # type: ignore[arg-type]
    out = []
    created = False
    for org_id in dict.fromkeys(listed):
        summary = org_summary(db, org_id)
        if not summary:
            continue
        plans = len(_plans_from(db, org_id, user_id))
        new = unread_by_org.get(summary["org_uuid"], 0)
        learner_here = org_id not in helping or org_id in member_of
        inbox = school_chats.find(db, org_id, user_id) if learner_here and roles.org_role(db, org_id, user_id) not in roles.STAFF_ROLES else None
        if learner_here and not inbox and roles.org_role(db, org_id, user_id) == "learner":
            inbox = school_chats.school_chat(db, org_id, user_id)
            created = True
        fallback = "Helping on a plan" if not learner_here else "Ask us anything" if platform and org_id == platform.id else ""
        line = " · ".join(part for part in (f"{plans} plan{'' if plans == 1 else 's'}" if plans else None, f"{new} new" if new else None) if part)
        out.append({**summary, "plans": plans, "unread": new, "line": line or fallback, "inbox_uuid": inbox.conversation_uuid if inbox else None, "helping": not learner_here})
    if created:
        # A read that makes the learner's inbox keeps it, so the id it hands out opens (FEED-774).
        db.commit()
    return out


def home(db: Session, current_user: PublicUser) -> dict:
    """CN-10: the learner's team, then their organizations, then their recent threads (Opportunities near you is the web's)."""
    from src.services.connect import inbox

    from src.services.connect import topics

    inbox.deliver(db, current_user)
    user_id = int(current_user.id)  # type: ignore[arg-type]
    topics.ensure_platform_inbox(db, user_id)
    db.commit()
    listed = threads(db, current_user)["threads"]
    from src.services.connect import team as your_team

    # CN-51: once someone accepts, each appears in the other's Connect: the learner's team here, and the teams they're on.
    teams = [summary for summary in (people.person(db, learner) for learner in your_team.teams_of(db, user_id)) if summary]
    return {"team": team(db, user_id), "teams": teams, "invitations": your_team.invitations(db, user_id),
            "organizations": organizations(db, user_id, listed), "recent": listed[:RECENT], "more": max(0, len(listed) - RECENT)}


# An organization's page (CN-13) and a person's page (CN-14)


def organization(db: Session, current_user: PublicUser, org_uuid: str) -> dict:
    """An organization's details and the learner's threads with it: its plans, its groups, its announcements and their inbox."""
    org = db.exec(select(Organization).where(Organization.org_uuid == org_uuid)).first()
    user_id = int(current_user.id)  # type: ignore[arg-type]
    if not org or org.id not in {item["id"] for item in organizations(db, user_id)}:
        raise HTTPException(status_code=404, detail="Organization not found")
    plans = [{"goal_uuid": goal.goal_uuid, "title": goal.title, "status": _value(goal.status), "icon": (goal.details or {}).get("icon")} for goal in _plans_from(db, int(org.id), user_id)]  # type: ignore[arg-type]
    mine = next((item for item in organizations(db, user_id) if item["id"] == org.id), {})
    # Someone on a learner's team only helps on their plans here: no inbox, and no plans of their own (FEED-729).
    return {"org": {**org_summary(db, int(org.id)), "description": org.description or "", "inbox_uuid": mine.get("inbox_uuid")}, "helping": bool(mine.get("helping")), "plans": plans, "threads": threads(db, current_user, org_uuid=org_uuid)["threads"]}  # type: ignore[arg-type,dict-item]


def person(db: Session, current_user: PublicUser, username: str) -> dict:
    """Who someone is, their published portfolio if any, and the threads in their context, newest first.

    No way to start a private chat with them, and nothing about what they can see (CN-14).
    """
    from src.db.portfolio import PortfolioVisibility

    user = db.exec(select(User).where(User.username == username)).first()
    viewer_id = int(current_user.id)  # type: ignore[arg-type]
    if not user or people.blocked(db, viewer_id, int(user.id)):  # type: ignore[arg-type]
        raise HTTPException(status_code=404, detail="No one goes by that handle")
    user_id = int(user.id)  # type: ignore[arg-type]
    portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == user_id)).first()
    published = bool(portfolio and _value(portfolio.visibility) == PortfolioVisibility.PUBLIC.value)
    shared = []
    for conversation, member in _my_threads(db, viewer_id):
        if user_id in {item.user_id for item in chats._members(db, conversation)}:
            row = thread_row(db, conversation, member, viewer_id)
            if row:
                shared.append(row)
    return {"person": people.person(db, user_id), "portfolio": {"username": user.username} if published else None, "threads": shared, "given": _given(db, user_id, viewer_id, user.username)}


def _given(db: Session, learner_id: int, viewer_id: int, username: str) -> dict | None:
    """CN-56: what a learner gave this member of their team: their private portfolio (to see, or comment on) and plans."""
    from src.services import portfolio_people
    from src.services.connect import team as your_team

    if not your_team.on_team(db, learner_id, viewer_id):
        return None
    portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == learner_id)).first()
    role = portfolio_people.role_for(db, portfolio, viewer_id) if portfolio else None
    plans = [{"goal_uuid": goal.goal_uuid, "title": goal.title, "level": level, "icon": (goal.details or {}).get("icon")}
             for goal in your_team._goals(db, learner_id) if (level := your_team._plan_level(db, goal, viewer_id)) != "off"]
    return {"portfolio": {"username": username, "can_comment": role == "commenter"} if role else None, "plans": plans}
