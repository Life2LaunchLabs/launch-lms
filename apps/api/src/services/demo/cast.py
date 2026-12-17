"""One cast of demo learners (C-11, DEV-378): the fake learners used everywhere a fake learner is needed.

The cast is the demo users (``DemoMember``): each a made-up person with a profile, goals and history on
this site. Demo sessions offer the ones marked for public demos; the Coach sandbox's Scenario picker,
user-test personas (``cast`` on add_test_personas copies a person into a fresh persona account) and
Coach tests (``learner.cast``) pick from the same list, so a tester, a demo visitor and a Coach test all
meet the same people.

One of them is always a brand-new learner with no profile yet (NEW_LEARNER), so onboarding can be
tested; ``ensure_new_learner`` adds them on sites that already have a cast.

Only demo users are ever in the cast: a handle names a DemoMember, never any other account, so nothing
here can copy or show a real person.
"""

import json
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlmodel import Session, select
from src.db.demo import DemoMember
from src.db.users import User

NEW_LEARNER = "new-learner"
NEW_LEARNER_NAME = ("Sam", "Okafor")
NEW_LEARNER_ROLE = "Brand-new learner, no profile yet"
NEW_LEARNER_ABOUT = "Just signed up. Has no profile, goals or history, so onboarding starts from the beginning."


def _main_org_id(db: Session) -> int | None:
    from src.services.orgs.owner import owner_org

    org = owner_org(db)
    return int(org.id) if org and org.id else None


def _knows(db: Session, user_id: int) -> dict:
    """What Coach knows about them, in the shape Coach reads for a real learner (coach.learner)."""
    from src.services.coach.learner import learner_context

    return learner_context(db, _main_org_id(db), user_id)


def person(db: Session, member: DemoMember, user: User, knows: bool = True) -> dict:
    context = _knows(db, user.id) if knows else {}
    return {
        "handle": member.handle or "",
        "user_id": user.id,
        "first_name": user.first_name or "",
        "last_name": user.last_name or "",
        "role_line": member.role_line,
        "description": member.description,
        "avatar_image": user.avatar_image or "",
        "user_uuid": user.user_uuid,
        "in_public_demo": member.pilotable,
        "new_learner": member.handle == NEW_LEARNER,
        "goal_count": len((context.get("doing") or {}).get("goals") or []),
        "knows": context,
        "knows_chars": len(json.dumps(context, default=str)) if context else 0,
    }


def cast(db: Session, knows: bool = True) -> list[dict]:
    """Everyone in the cast, in the Demo Studio's order."""
    members = db.exec(select(DemoMember).order_by(DemoMember.position, DemoMember.user_id)).all()  # type: ignore[arg-type]
    people = []
    for member in members:
        user = db.get(User, member.user_id)
        if user and member.handle:
            people.append(person(db, member, user, knows))
    return people


def find(db: Session, handle: str) -> tuple[DemoMember, User]:
    """A cast member by handle. Anything that isn't a demo user is not found."""
    member = db.exec(select(DemoMember).where(DemoMember.handle == (handle or "").strip().lower())).first()
    user = db.get(User, member.user_id) if member else None
    if not member or not user:
        raise HTTPException(status_code=404, detail="There is no one in the cast with that handle.")
    return member, user


def as_test_learner(db: Session, handle: str) -> dict:
    """A cast member in the shape of a Coach test's learner (CoachTestLearner), from their real profile and goals now."""
    _, user = find(db, handle)
    context = _knows(db, user.id)
    who, doing = context.get("who") or {}, context.get("doing") or {}
    return {
        "headline": who.get("headline", ""), "bio": who.get("bio", ""), "location": who.get("location", ""),
        "strengths": list(who.get("strengths") or []), "values": list(who.get("values") or []),
        "now": [item.get("title", "") for item in who.get("now") or [] if item.get("title")],
        "goals": [
            {"title": goal["title"], "why": goal.get("why", ""), "next_steps": list(goal.get("next_steps") or [])}
            for goal in doing.get("goals") or [] if goal.get("title")
        ],
    }


def resolved_learner(db: Session, learner: dict) -> dict:
    """A Coach test's learner as the run should see it: a cast member's profile as it stands, or the written one."""
    handle = (learner or {}).get("cast") or ""
    if not handle:
        return learner
    try:
        return as_test_learner(db, handle)
    except HTTPException:
        # Removed from the cast since the test was written: keep what the test last showed.
        return learner


def ensure_new_learner(db: Session) -> bool:
    """Add the brand-new learner to a site that has a cast but no new learner. Returns True when added."""
    from src.services.demo.users import CreateDemoUser, OrgChoice, create_demo_user
    from src.services.demo.cohort import default_org

    members = db.exec(select(DemoMember)).all()
    if not members or any(member.handle == NEW_LEARNER for member in members):
        return False
    org = default_org(db)
    first, last = NEW_LEARNER_NAME
    made = create_demo_user(db, 0, CreateDemoUser(
        first_name=first, last_name=last, role_line=NEW_LEARNER_ROLE, description=NEW_LEARNER_ABOUT,
        orgs=[OrgChoice(slug=org.slug, role="student")], pilotable=False,
    ))
    member = db.get(DemoMember, made["user_id"])
    user = db.get(User, made["user_id"])
    if member is None or user is None:
        return False
    member.handle = NEW_LEARNER
    # Starts like an account the front page's sign-up just made, so onboarding opens first.
    from src.services.auth.welcome import signup_profile

    started_at = datetime.now(timezone.utc).isoformat()
    user.details = {"onboarding": {"started_at": started_at}}
    user.profile = signup_profile(started_at)
    db.add(member)
    db.add(user)
    db.commit()
    return True


def ensure_new_learner_on_startup(engine) -> None:
    import logging

    try:
        with Session(engine) as db:
            if ensure_new_learner(db):
                logging.getLogger(__name__).info("Added the brand-new learner to the demo cast.")
    except Exception:  # never block startup on the demo cast
        logging.getLogger(__name__).exception("Could not add the brand-new learner to the demo cast.")
