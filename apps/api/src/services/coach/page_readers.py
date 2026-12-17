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


def _plan_school(db: Session, org_id: int, user_id: int, path: str | None) -> int:
    """The school My Education Plan shows, picked as the page picks it (MyEpp): the one ?org= names among the
    schools supporting the learner, else the first of them, else the organization Coach was asked in.
    Learners use the main site, so the chat's org is usually not their school (UT-88)."""
    from urllib.parse import parse_qs, urlsplit

    from src.db.learner_support import LearnerSupport
    from src.db.organizations import Organization
    from src.services.orgs import school_records

    asked = (parse_qs(urlsplit(path or "").query).get("org") or [""])[0]
    rows = db.exec(select(LearnerSupport, Organization).join(Organization, Organization.id == LearnerSupport.org_id)
                   .where(LearnerSupport.user_id == user_id, LearnerSupport.status == "active").order_by(LearnerSupport.id)).all()
    schools = [org for _support, org in rows if school_records.enabled(db, org.id)]
    picked = next((org for org in schools if asked and org.slug == asked), None) or next(iter(schools), None)
    return picked.id if picked else org_id


def _education_plan(db: Session, org_id: int, user_id: int, path: str | None = None) -> dict:
    """The learner's own course plan and credit tally, as My Education Plan shows it; nothing when the org doesn't support their plan."""
    from src.db.learner_support import LearnerSupport
    from src.services.epp import courses
    from src.services.school import roles

    org_id = _plan_school(db, org_id, user_id, path)
    support = db.exec(select(LearnerSupport).where(LearnerSupport.org_id == org_id, LearnerSupport.user_id == user_id)).first()
    if not support or support.status != "active" or roles.org_role(db, org_id, user_id) != "learner":
        return {"education_plan": "This organization doesn't keep an education plan for the learner."}
    found = courses.rows(db, org_id, user_id)
    tally = courses.tally(found)
    return {
        "credits": {key: tally[key] for key in ("required", "completed", "in_progress", "planned", "left")},
        "areas": [{"area": area["label"], "required": area["required"], "completed": area["completed"], "in_progress": area["in_progress"], "planned": area["planned"], "left": area["left"]}
                  for area in tally["areas"] if area["required"] or area["completed"] or area["in_progress"] or area["planned"]],
        "courses": [{"grade": row.grade, "title": _clip(row.title, 120), "subject": row.subject, "credits": row.credits, "status": row.status} for row in found],
    }


def _memberships(db: Session, user_id: int) -> list[dict]:
    from src.db.organizations import Organization
    from src.db.user_organizations import UserOrganization

    rows = db.exec(select(Organization).join(UserOrganization, UserOrganization.org_id == Organization.id).where(UserOrganization.user_id == user_id).limit(12)).all()
    return [{"name": _clip(row.name, 120)} for row in rows]


def _organization(db: Session, slug: str) -> dict | None:
    """An organization's public page: its name and description, as anyone can see them."""
    from src.db.organizations import Organization

    row = db.exec(select(Organization).where(Organization.slug == slug)).first()
    return {"name": _clip(row.name, 120), "description": _clip(row.description, 600)} if row else None


def _offers(db: Session, org_id: int, offer: str | None = None) -> list[dict]:
    """The organization's publicly listed offers, as its Store lists them."""
    from src.db.payments.payments_offers import PaymentsOffer

    query = select(PaymentsOffer).where(PaymentsOffer.org_id == org_id, PaymentsOffer.is_publicly_listed == True)  # noqa: E712
    if offer:
        query = query.where((PaymentsOffer.offer_uuid == offer) | (PaymentsOffer.id == (int(offer) if offer.isdigit() else -1)))
    rows = db.exec(query.limit(12)).all()
    return [{"name": _clip(row.name, 120), "description": _clip(row.description, 400), "price": f"{row.amount:g} {row.currency}",
             "kind": str(getattr(row.offer_type, "value", row.offer_type))} for row in rows]


def _search_term(path: str | None) -> str:
    from urllib.parse import parse_qs, urlsplit

    query = parse_qs(urlsplit(path or "").query)
    return _clip((query.get("q") or query.get("query") or [""])[0], 200)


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
    (r"^/resource/(?P<uuid>" + UUIDISH + r")$", "A resource", ["Open the resource", "Save it", "Add a note"],
     lambda db, org, user, match: {"resource": _resource(db, org, user, match["uuid"])}),
    (r"^/resources?(/.*)?$", "Saved resources", ["Open a resource", "Add a note"], lambda db, org, user, _: {"saved_resources": _saved_resources(db, user)}),
    (r"^/(portfolio/badges|badges)(/.*)?$", "Badges the learner holds", ["Open a badge", "Share a badge"], lambda db, org, user, _: {"badges": _badges(db, user)}),
    (r"^/(portfolio|account)(/.*)?$", "The learner's own portfolio and profile", ["Edit the profile", "Add a project", "Add to the timeline"],
     lambda db, org, user, _: {"portfolio": _portfolio(db, org, user)}),
    (r"^/connect(/.*)?$", "Connect: the learner's conversations with staff and groups", ["Open a conversation", "Send a message"],
     lambda db, org, user, _: {"conversations": _conversations(db, user)}),
    (r"^/life(/.*)?$", "Life plan: phases, costs and where the learner is headed", ["Add a phase", "Compare options"], lambda db, org, user, _: {"goals": _goals(db, org, user)}),
    (r"^/epp(/.*)?$", "My Education Plan and Profile: the learner's courses by grade and their credits toward the diploma", ["Look at credits", "Plan courses", "Add a course"],
     None),
    (r"^/search(/.*)?$", "Search results for what the learner typed", ["Open a result", "Search again"], None),
    (r"^/organization/(?P<slug>[A-Za-z0-9_-]{1,120})(/.*)?$", "An organization's page", ["Ask to join", "Look at its plans"],
     lambda db, org, user, match: {"organization": _organization(db, match["slug"]), "member_of": _memberships(db, user)}),
    (r"^/organizations(/.*)?$", "Organizations: the ones the learner belongs to and others they can join", ["Open an organization", "Ask to join"],
     lambda db, org, user, _: {"member_of": _memberships(db, user)}),
    (r"^/coach$", "Coach in full screen: the learner's chat with Coach", ["Keep talking with Coach", "Start a new chat"],
     lambda db, org, user, _: {"goals": _goals(db, org, user)}),
    (r"^/store/offers/(?P<offer>[A-Za-z0-9_-]{1,120})$", "An offer in the organization's Store", ["Buy it", "Back to the Store"],
     lambda db, org, user, match: {"offer": next(iter(_offers(db, org, match["offer"])), None)}),
    (r"^/store(/.*)?$", "Store: what the organization offers", ["Open an offer", "Buy an offer"], lambda db, org, user, _: {"offers": _offers(db, org)}),
]

# Plan pages go to the goal reader with the goal (and step) from the path.
GOAL_PAGE = re.compile(r"^/plans/(?P<goal>(?!phase/|shared/)" + UUIDISH + r")(/steps/(?P<step>" + UUIDISH + r")(/activity)?|/launch|/story)?$")


def read_page(db: Session, org_id: int, user_id: int, path: str | None, title: str | None) -> dict:
    """What the page is, what the learner sees there and what they can do next (R1)."""
    bare = learner_path(path)
    for pattern, what, actions, reader in PAGES:
        match = re.match(pattern, bare)
        if match:
            found = reader(db, org_id, user_id, match) if reader else {}
            if pattern.startswith(r"^/search"):
                found = {"searched_for": _search_term(path)}
            if pattern.startswith(r"^/epp"):
                found = _education_plan(db, org_id, user_id, path)
            seen = {key: value for key, value in found.items() if value}
            return {"page": what, "title": _clip(title, 200), "path": bare, "can_do": actions, **seen}
    # A page with no reader of its own: Coach still gets its title and what the learner is working on.
    return {"page": "A page in the learner app", "title": _clip(title, 200), "path": bare, "can_do": ["Ask Coach about this page"],
            **{key: value for key, value in {"goals": _goals(db, org_id, user_id)}.items() if value}}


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
