"""Your team (TH-3): the people a learner brings into their plans, what each sees, and the team thread.

Your team is the people the learner invited by email or username (CN-50); organization staff are on it only if the
learner invited them. Someone invited joins only once they accept, and then each appears in the other's Connect
(CN-51). The learner sets what each member sees: the private portfolio (see, comment) and each plan (view, comment;
plan_thread.set_team_access), and turning any of it off takes effect at once (CN-53, CN-54). Removing a member takes
all of it away and takes them out of every topic; their earlier messages stay, marked as from someone no longer on the
team (CN-55).

The team thread (team_thread.py) is one conversation per learner (kind ``team``) with topics (CN-52): the learner starts one and picks
who's in it, and talk with one member is a topic with that one member, never a separate direct thread. A topic is read
by the learner and the members in it (everyone on the team when it's for everyone). Staff never read it (CN-33).
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlmodel import Session, col, select

from src.db.goal_sharing import PlanCollaborator
from src.db.goals import Goal
from src.db.organizations import Organization
from src.db.portfolio import Portfolio
from src.db.portfolio_people import PortfolioPerson
from src.db.portfolio_records import PortfolioContact
from src.db.users import PublicUser, User
from src.services.connect import people, team_thread
from src.services.goals.sharing_roles import _stamp
from src.services.users import account_emails

ACTIVE, INVITED = "active", "invited"
NOTICE = "Only people on your team can start a thread with just you. Teachers and staff reach you in your plans’ threads."


# Who's on the team


def _portfolio(db: Session, user_id: int) -> Portfolio | None:
    return db.exec(select(Portfolio).where(Portfolio.user_id == user_id)).first()


def _rows(db: Session, learner_id: int, status: str | None = ACTIVE) -> list[PortfolioPerson]:
    portfolio = _portfolio(db, learner_id)
    if not portfolio:
        return []
    query = select(PortfolioPerson).where(PortfolioPerson.portfolio_id == portfolio.id)
    if status:
        query = query.where(PortfolioPerson.status == status)
    return [row for row in db.exec(query.order_by(col(PortfolioPerson.id))).all() if not people.blocked(db, learner_id, row.user_id)]


def member_ids(db: Session, learner_id: int) -> list[int]:
    """Everyone on the learner's team who accepted (CN-50, CN-51)."""
    return [row.user_id for row in _rows(db, learner_id)]


def on_team(db: Session, learner_id: int, user_id: int) -> bool:
    return user_id in member_ids(db, learner_id)


def teams_of(db: Session, user_id: int) -> list[int]:
    """The learners whose team this person accepted a place on."""
    owners = db.exec(select(Portfolio.user_id).join(PortfolioPerson, PortfolioPerson.portfolio_id == Portfolio.id).where(
        PortfolioPerson.user_id == user_id, PortfolioPerson.status == ACTIVE,
    ).order_by(col(PortfolioPerson.id))).all()
    return [int(owner) for owner in owners if owner and not people.blocked(db, int(owner), user_id)]


def label(db: Session, learner_id: int, user_id: int) -> str:
    """How the learner describes them (a parent, a mentor), from My people."""
    portfolio = _portfolio(db, learner_id)
    contact = db.exec(select(PortfolioContact).where(PortfolioContact.portfolio_id == portfolio.id, PortfolioContact.linked_user_id == user_id)).first() if portfolio else None
    return (contact.role_label or "").strip() if contact else ""


def _goals(db: Session, learner_id: int) -> list[Goal]:
    from src.services.connect import workspace

    return list(db.exec(select(Goal).where(
        (Goal.owner_user_id == learner_id) | (Goal.subject_user_id == learner_id), col(Goal.status).in_(workspace.LIVE),  # type: ignore[arg-type]
    ).order_by(col(Goal.id))).all())


def _plan_level(db: Session, goal: Goal, user_id: int) -> str:
    from src.services.goals import access

    found = access.membership(db, goal, user_id)
    if not found or not found[0].active:
        return "off"
    return "comment" if "comment" in access.normalized(found[1].capabilities) or found[1].key == "commenter" else "view"


def plan_viewers(db: Session, learner_id: int, goal: Goal) -> list[int]:
    """The people on the learner's team who can see this plan (CN-131)."""
    return [user_id for user_id in member_ids(db, learner_id) if _plan_level(db, goal, user_id) != "off"]


def _sees(db: Session, learner_id: int, row: PortfolioPerson) -> str:
    plans = sum(1 for goal in _goals(db, learner_id) if _plan_level(db, goal, row.user_id) != "off")
    parts = [part for part in ("portfolio" if row.portfolio else None, f"{plans} plan{'' if plans == 1 else 's'}" if plans else None) if part]
    if not parts:
        return "nothing shared yet"
    if parts == ["portfolio"]:
        return "sees your private portfolio"
    return " and ".join(parts)


def _member_dict(db: Session, learner_id: int, row: PortfolioPerson) -> dict | None:
    person = people.person(db, row.user_id)
    if not person:
        return None
    return {"user": person, "label": label(db, learner_id, row.user_id), "sees": _sees(db, learner_id, row), "invited": row.creation_date if row.status != ACTIVE else None}


def overview(db: Session, current_user: PublicUser) -> dict:
    """Your team: the members, then who hasn't accepted yet (CN-50, CN-51)."""
    from src.services.connect import team_invites

    learner = int(current_user.id)  # type: ignore[arg-type]
    members = [item for item in (_member_dict(db, learner, row) for row in _rows(db, learner)) if item]
    waiting = [item for item in (_member_dict(db, learner, row) for row in _rows(db, learner, INVITED)) if item] + team_invites.waiting(db, _portfolio(db, learner))
    thread = team_thread.thread_for(db, learner, create=bool(members))
    db.commit()
    return {"members": members, "waiting": waiting, "notice": NOTICE, "thread_uuid": thread.conversation_uuid if thread else None}


def _target(db: Session, current_user: PublicUser, handle: str) -> User:
    from src.services import portfolio_people

    user = portfolio_people._target(db, handle)
    if user.id == current_user.id:
        raise HTTPException(status_code=422, detail="That's you")
    if people.blocked(db, int(current_user.id), int(user.id)):  # type: ignore[arg-type]
        raise HTTPException(status_code=404, detail=f"No one goes by {handle.strip()}")
    return user


def invite(db: Session, current_user: PublicUser, handle: str) -> dict:
    """Invite someone by email or username (CN-50). They join once they accept (CN-51); inviting again resends it."""
    from src.services import portfolio as portfolio_service

    from src.services.connect import team_invites

    portfolio = _portfolio(db, int(current_user.id)) or portfolio_service.get_or_create_portfolio(current_user, db)  # type: ignore[arg-type]
    learner = db.get(User, current_user.id)
    raw = (handle or "").strip()
    if "@" in raw.lstrip("@") and not account_emails.find_user(db, raw):
        # No account with that address yet: the invitation waits for them, and an email tells them (CN-50).
        if "." not in raw.rsplit("@", 1)[-1]:
            raise HTTPException(status_code=422, detail="That doesn't look like an email address")
        team_invites.by_email(db, learner, portfolio, raw)  # type: ignore[arg-type]
        return overview(db, current_user)
    user = _target(db, current_user, handle)
    row = db.exec(select(PortfolioPerson).where(PortfolioPerson.portfolio_id == portfolio.id, PortfolioPerson.user_id == user.id)).first()
    now = _stamp()
    if row and row.status == ACTIVE:
        raise HTTPException(status_code=409, detail=f"{people.person(db, int(user.id))['name']} is already on your team")  # type: ignore[index, arg-type]
    if row:
        row.update_date = now
    else:
        # Nothing shared until the learner says so (CN-53): a new member sees no portfolio and no plan.
        row = PortfolioPerson(portfolio_id=int(portfolio.id), user_id=int(user.id), role="viewer", portfolio=False, plans=False,  # type: ignore[arg-type]
                              added_by_user_id=current_user.id, status=INVITED, creation_date=now, update_date=now)
    db.add(row)
    db.commit()
    team_invites.send(db, learner, user.email, has_account=True)  # type: ignore[arg-type]
    return overview(db, current_user)


def _row(db: Session, learner_id: int, user_uuid: str, status: str | None = None) -> PortfolioPerson:
    user = db.exec(select(User).where(User.user_uuid == user_uuid)).first()
    portfolio = _portfolio(db, learner_id)
    row = db.exec(select(PortfolioPerson).where(PortfolioPerson.portfolio_id == portfolio.id, PortfolioPerson.user_id == user.id)).first() if user and portfolio else None
    if not row or (status and row.status != status):
        raise HTTPException(status_code=404, detail="They aren't on your team")
    return row


def resend(db: Session, current_user: PublicUser, user_uuid: str) -> dict:
    """Send an invitation again, by email too (CN-50)."""
    from src.services.connect import team_invites

    learner = db.get(User, current_user.id)
    portfolio = _portfolio(db, int(current_user.id))  # type: ignore[arg-type]
    if portfolio and team_invites.resend(db, learner, portfolio, user_uuid):  # type: ignore[arg-type]
        return overview(db, current_user)
    row = _row(db, int(current_user.id), user_uuid, INVITED)  # type: ignore[arg-type]
    row.update_date = _stamp()
    db.add(row)
    db.commit()
    invited = db.get(User, row.user_id)
    if invited:
        team_invites.send(db, learner, invited.email, has_account=True)  # type: ignore[arg-type]
    return overview(db, current_user)


# The invited person's side (CN-51)


def invitations(db: Session, user_id: int) -> list[dict]:
    """Teams this person was invited onto and hasn't answered yet, including ones sent to their address before they had an account."""
    from src.services.connect import team_invites

    team_invites.claim(db, user_id)
    rows = db.exec(select(PortfolioPerson, Portfolio.user_id).join(Portfolio, Portfolio.id == PortfolioPerson.portfolio_id).where(
        PortfolioPerson.user_id == user_id, PortfolioPerson.status == INVITED,
    ).order_by(col(PortfolioPerson.update_date).desc())).all()
    out = []
    for row, owner in rows:
        person = people.person(db, int(owner)) if not people.blocked(db, int(owner), user_id) else None
        if person:
            out.append({"learner": person, "invited": row.update_date or row.creation_date})
    return out


def answer(db: Session, current_user: PublicUser, learner_uuid: str, accept: bool) -> dict:
    """Accept a place on someone's team, or decline it (silently: it just goes away)."""
    from src.services.connect import team_invites

    team_invites.claim(db, int(current_user.id))  # type: ignore[arg-type]
    learner = db.exec(select(User).where(User.user_uuid == learner_uuid)).first()
    portfolio = _portfolio(db, int(learner.id)) if learner else None  # type: ignore[arg-type]
    row = db.exec(select(PortfolioPerson).where(PortfolioPerson.portfolio_id == portfolio.id, PortfolioPerson.user_id == current_user.id,
                                                PortfolioPerson.status == INVITED)).first() if portfolio else None
    if not row or not learner:
        raise HTTPException(status_code=404, detail="That invitation isn't open")
    if accept:
        row.status, row.update_date = ACTIVE, _stamp()
        db.add(row)
        db.flush()
        team_thread.thread_for(db, int(learner.id))  # type: ignore[arg-type]
    else:
        db.delete(row)
    db.commit()
    return {"invitations": invitations(db, int(current_user.id)), "accepted": accept}  # type: ignore[arg-type]


# What each member sees (CN-53, CN-54)


def _learner_only(current_user: PublicUser) -> int:
    return int(current_user.id)  # type: ignore[arg-type]


def access(db: Session, current_user: PublicUser, user_uuid: str) -> dict:
    """What one member sees: the private portfolio and every plan, for the learner to change."""
    learner = _learner_only(current_user)
    row = _row(db, learner, user_uuid, ACTIVE)
    plans = []
    for goal in _goals(db, learner):
        org = db.get(Organization, goal.org_id) if goal.org_id else None
        plans.append({"goal_uuid": goal.goal_uuid, "title": goal.title, "line": org.name if org else "Your own plan", "level": _plan_level(db, goal, row.user_id),
                      "icon": (goal.details or {}).get("icon")})
    return {
        "user": people.person(db, row.user_id), "label": label(db, learner, row.user_id),
        "portfolio": {"see": bool(row.portfolio), "comment": bool(row.portfolio and row.role == "commenter")},
        "plans": plans,
    }


def set_portfolio(db: Session, current_user: PublicUser, user_uuid: str, see: bool, comment: bool) -> dict:
    """The private portfolio: see it, and comment on it (which needs seeing it). Off is off at once (CN-54)."""
    learner = _learner_only(current_user)
    row = _row(db, learner, user_uuid, ACTIVE)
    row.portfolio, row.role, row.update_date = bool(see), "commenter" if see and comment else "viewer", _stamp()
    db.add(row)
    db.commit()
    return access(db, current_user, user_uuid)


def set_plan(db: Session, current_user: PublicUser, user_uuid: str, goal_uuid: str, level: str) -> dict:
    """One plan for one member: view, comment or off (plan_thread.set_team_access, which also opens or closes its My team room)."""
    from src.services.connect import plan_thread

    _row(db, _learner_only(current_user), user_uuid, ACTIVE)
    plan_thread.set_team_access(db, current_user, goal_uuid, user_uuid, level)
    return access(db, current_user, user_uuid)


def remove(db: Session, current_user: PublicUser, user_uuid: str) -> dict:
    """Take someone off the team, or take back an invitation (CN-55): every plan, the portfolio and every topic go at once."""
    from src.services.connect import workspace

    learner = _learner_only(current_user)
    row = _row(db, learner, user_uuid)
    user_id = row.user_id
    now = _stamp()
    for goal in _goals(db, learner):
        if goal.owner_user_id == user_id:
            continue
        collaborator = db.exec(select(PlanCollaborator).where(PlanCollaborator.goal_id == goal.id, PlanCollaborator.user_id == user_id, PlanCollaborator.active == True)).first()  # noqa: E712
        if collaborator and not _is_staff(db, goal, user_id):
            collaborator.active, collaborator.in_main, collaborator.update_date = False, False, now
            db.add(collaborator)
            db.flush()
            workspace.sync_goal(db, goal)
    db.delete(row)
    team_thread.drop_member(db, learner, user_id)
    db.commit()
    return overview(db, current_user)


def _is_staff(db: Session, goal: Goal, user_id: int) -> bool:
    from src.services.connect import rooms
    from src.services.school import roles as school_roles

    return bool(rooms.external(goal) and school_roles.is_staff(db, int(goal.org_id), user_id))  # type: ignore[arg-type]
