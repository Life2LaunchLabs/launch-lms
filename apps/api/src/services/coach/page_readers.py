"""Page context for every learner page (CO-13, DEV-376).

Goal, goal list and group goal pages have their own readers (services/goals/coach_context). Every
other learner page is read here from its path: what the page is, what the learner sees there, and
what they can do next (R1). A reader only ever reads the signed-in learner's own records, or a
record the learner can open themselves, so Coach only gets what that learner can see (R3). The
browser's path says where the learner is, never what they may see.
"""

from __future__ import annotations

import re
from collections.abc import Callable

from sqlmodel import Session, select

ORG_PREFIX = re.compile(r"^/orgs/[^/]+(?=/|$)")
UUIDISH = r"[A-Za-z0-9_-]{1,120}"


def learner_path(path: str | None) -> str:
    """The page's path without the org prefix or query, e.g. /plans/goal_x."""
    bare = (path or "/").split("?", 1)[0].split("#", 1)[0]
    return ORG_PREFIX.sub("", bare) or "/"


def _clip(text: str | None, limit: int) -> str:
    return (text or "").strip()[:limit]


def _goals(db: Session, org_id: int, user_id: int) -> dict:
    from src.services.coach.learner import doing

    return doing(db, org_id, user_id)


def _portfolio(db: Session, org_id: int, user_id: int) -> dict:
    from src.services.coach.learner import who

    return who(db, user_id, org_id)


def _saved_resources(db: Session, user_id: int) -> list[dict]:
    from src.db.resources import Resource, UserSavedResource

    rows = db.exec(select(Resource).join(UserSavedResource, UserSavedResource.resource_id == Resource.id).where(UserSavedResource.user_id == user_id).limit(12)).all()
    return [{"title": _clip(row.title, 200), "type": str(getattr(row.resource_type, "value", row.resource_type) or "")} for row in rows]


def _resource(db: Session, org_id: int, user_id: int, resource_uuid: str) -> dict | None:
    """A resource the learner can open; None when they can't."""
    from src.db.resources import Resource, UserSavedResource
    from src.db.users import PublicUser, User
    from src.services.resources import _resource_in_accessible_channel

    row = db.exec(select(Resource).where(Resource.resource_uuid == resource_uuid)).first()
    user = db.get(User, user_id)
    if not row or not user:
        return None
    saved = db.exec(select(UserSavedResource.id).where(UserSavedResource.user_id == user_id, UserSavedResource.resource_id == row.id)).first()
    if not saved and not _resource_in_accessible_channel(row, db, PublicUser.model_validate(user)):
        return None
    return {"title": _clip(row.title, 200), "type": str(getattr(row.resource_type, "value", row.resource_type) or ""), "description": _clip(row.description, 1200), "provider": _clip(getattr(row, "provider_name", ""), 120)}


def _conversations(db: Session, user_id: int) -> list[dict]:
    from src.db.conversations import Conversation, ConversationMember

    rows = db.exec(select(Conversation).join(ConversationMember, ConversationMember.conversation_id == Conversation.id).where(ConversationMember.user_id == user_id).limit(12)).all()
    return [{"title": _clip(row.title, 120) or "Conversation"} for row in rows]


def _badges(db: Session, user_id: int) -> list[dict]:
    from src.db.badges import BadgeAward
    from src.db.goals import GoalTemplate

    rows = db.exec(select(BadgeAward, GoalTemplate).join(GoalTemplate, GoalTemplate.id == BadgeAward.template_id, isouter=True).where(BadgeAward.user_id == user_id).limit(20)).all()
    return [{"title": _clip(template.title if template else "Badge", 200), "status": str(getattr(award.status, "value", award.status))} for award, template in rows]


Reader = Callable[[Session, int, int, re.Match], dict]

# Order matters: the first matching path wins. Each entry: pattern, what the page is, what the learner can do, reader.
PAGES: list[tuple[str, str, list[str], Reader | None]] = [
    (r"^/(hub)?$", "Home: the learner's current phase and the goals they're working on", ["Open a goal", "Add a goal", "Ask Coach about what to do next"],
     lambda db, org, user, _: {"goals": _goals(db, org, user)}),
    (r"^/plans/phase/[^/]+(/(budget|threshold|suggestions))?$", "Phase page: the stretch of life the learner is in, with its goals, budget and threshold", ["Change the phase", "Add a goal", "Look at the budget"],
     lambda db, org, user, _: {"goals": _goals(db, org, user)}),
    (r"^/plans$", "Goals: every goal the learner has", ["Open a goal", "Add a goal"], lambda db, org, user, _: {"goals": _goals(db, org, user)}),
    (r"^/discover/resources/(?P<uuid>" + UUIDISH + r")$", "A resource in Discover", ["Open the resource", "Save it", "Add a note"],
     lambda db, org, user, match: {"resource": _resource(db, org, user, match["uuid"])}),
    (r"^/discover(/.*)?$", "Discover: plans, resources, careers and schools to explore", ["Search", "Browse a channel", "Start a plan"],
     lambda db, org, user, _: {"saved_resources": _saved_resources(db, user)}),
    (r"^/resources?(/.*)?$", "Saved resources", ["Open a resource", "Add a note"], lambda db, org, user, _: {"saved_resources": _saved_resources(db, user)}),
    (r"^/(portfolio/badges|badges)(/.*)?$", "Badges the learner holds", ["Open a badge", "Share a badge"], lambda db, org, user, _: {"badges": _badges(db, user)}),
    (r"^/(portfolio|account)(/.*)?$", "The learner's own portfolio and profile", ["Edit the profile", "Add a project", "Add to the timeline"],
     lambda db, org, user, _: {"portfolio": _portfolio(db, org, user)}),
    (r"^/connect(/.*)?$", "Connect: the learner's conversations with staff and groups", ["Open a conversation", "Send a message"],
     lambda db, org, user, _: {"conversations": _conversations(db, user)}),
    (r"^/life(/.*)?$", "Life plan: phases, costs and where the learner is headed", ["Add a phase", "Compare options"], lambda db, org, user, _: {"goals": _goals(db, org, user)}),
    (r"^/(epp)(/.*)?$", "Education plan and profile", ["Look at credits", "Plan courses"], None),
    (r"^/(search)(/.*)?$", "Search results", ["Open a result"], None),
    (r"^/(organization|organizations)(/.*)?$", "Organizations the learner can join", ["Open an organization", "Ask to join"], None),
    (r"^/coach$", "Coach in full screen", ["Keep talking with Coach"], None),
]

# Plan pages go to the goal reader with the goal (and step) from the path.
GOAL_PAGE = re.compile(r"^/plans/(?P<goal>(?!phase/|shared/)" + UUIDISH + r")(/steps/(?P<step>" + UUIDISH + r")(/activity)?|/launch|/story)?$")


def read_page(db: Session, org_id: int, user_id: int, path: str | None, title: str | None) -> dict:
    """What the page is, what the learner sees there and what they can do next (R1)."""
    bare = learner_path(path)
    for pattern, what, actions, reader in PAGES:
        match = re.match(pattern, bare)
        if match:
            seen = {key: value for key, value in (reader(db, org_id, user_id, match) if reader else {}).items() if value}
            return {"page": what, "title": _clip(title, 200), "path": bare, "can_do": actions, **seen}
    return {"page": "A page in the learner app", "title": _clip(title, 200), "path": bare, "can_do": []}


def _longest_list(value) -> list | None:
    """The longest list anywhere in the facts, to shorten first."""
    best: list | None = None
    items = value.values() if isinstance(value, dict) else value if isinstance(value, list) else []
    for item in items:
        if isinstance(item, list) and item and (best is None or len(item) > len(best)):
            best = item
        inner = _longest_list(item) if isinstance(item, (dict, list)) else None
        if inner and (best is None or len(inner) > len(best)):
            best = inner
    return best


def fit(facts: dict, limit: int) -> tuple[dict, bool]:
    """R2: the page's facts within ``limit`` characters, dropping list items from the longest list first."""
    import json

    cut = False
    while len(json.dumps(facts, default=str)) > limit:
        longest = _longest_list(facts)
        if not longest:
            facts = {key: facts[key] for key in ("page", "title", "path", "can_do") if key in facts}
            cut = True
            break
        longest.pop()
        cut = True
    return facts, cut
