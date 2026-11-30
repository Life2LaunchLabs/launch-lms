"""Coach rooms: a learner's Coach chats kept with what they're about (CO-1).

Every context a learner works in (one of their plans, their portfolio, a group they're in, the organization) has a
Coach room holding many chats (CN-71). A chat can be tagged with several contexts; the tags decide which rooms list it
and never move it, and a chat with no tags is Unfiled (CN-73). Everything here reads and writes only the asking
learner's own chats in one organization, so no staff or team member ever reads them (CN-74).
"""

from datetime import datetime

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlmodel import Session, select

from src.db.goals import Goal, GoalStatus
from src.db.hub import HubConversation, HubConversationContext, HubConversationMessage
from src.db.organizations import Organization
from src.db.usergroup_user import UserGroupUser
from src.db.usergroups import UserGroup
from src.security.org_auth import require_org_membership
from src.services.goals import retired

STARTER_KIND = "starter"
MAX_TAGS = 8
# Statuses whose plan still has a thread a learner can open.
_PLAN_STATUSES = (GoalStatus.ACTIVE, GoalStatus.FINISHED, GoalStatus.PENDING)


class NewChatTags(BaseModel):
    """A request that can start a chat: the tags it starts with when sent from a context's Coach room (CN-71), and the
    context it was started from, such as a plan's step (CN-75)."""

    contexts: list[str] = Field(default_factory=list, max_length=MAX_TAGS)
    started_from: str | None = Field(default=None, max_length=200)


def context_kind(key: str) -> str:
    return key.split(":", 1)[0]


def learner_contexts(db: Session, org_id: int, user_id: int) -> dict[str, dict]:
    """Every context this learner can keep Coach chats with in this organization, by key, in display order."""
    contexts: dict[str, dict] = {}
    goals = db.exec(
        select(Goal).where(
            # The learner's own plans, as their Plans list has them: issued to them (by this organization or a school),
            # or their own with no one else as its subject. Personal plans often have no organization, so the plan's
            # organization doesn't decide (CN-71). A plan staff own for someone else is that learner's context, not
            # theirs (CN-74).
            or_(Goal.subject_user_id == user_id, (Goal.owner_user_id == user_id) & Goal.subject_user_id.is_(None)),  # type: ignore[union-attr]
            Goal.status.in_([status.value for status in _PLAN_STATUSES]),  # type: ignore[attr-defined]
            retired.shown(),
        ).order_by(Goal.id)
    ).all()
    for goal in goals:
        key = f"plan:{goal.goal_uuid}"
        contexts[key] = {"key": key, "kind": "plan", "label": goal.title, "status": str(getattr(goal.status, "value", goal.status))}
    contexts["portfolio"] = {"key": "portfolio", "kind": "portfolio", "label": "My portfolio"}
    groups = db.exec(
        select(UserGroup)
        .join(UserGroupUser, UserGroupUser.usergroup_id == UserGroup.id)
        .where(UserGroupUser.user_id == user_id, UserGroup.org_id == org_id)
        .order_by(UserGroup.name)
    ).all()
    for group in groups:
        if not group.usergroup_uuid:
            continue
        key = f"group:{group.usergroup_uuid}"
        contexts[key] = {"key": key, "kind": "group", "label": group.name}
    org = db.get(Organization, org_id)
    contexts["org"] = {"key": "org", "kind": "org", "label": org.name if org else "Organization"}
    return contexts


def require_context(db: Session, org_id: int, user_id: int, key: str) -> dict:
    """The learner's own context with this key, or 404: a context someone else works in has no room for them."""
    require_org_membership(user_id, org_id, db)
    context = learner_contexts(db, org_id, user_id).get(key)
    if context is None:
        raise HTTPException(status_code=404, detail="Coach room not found")
    return context


def checked_tags(db: Session, org_id: int, user_id: int, keys: list[str]) -> list[str]:
    """Tags kept as given (no repeats), each one a context of this learner's; anything else is refused."""
    wanted = list(dict.fromkeys(key.strip() for key in keys if key and key.strip()))
    if len(wanted) > MAX_TAGS:
        raise HTTPException(status_code=422, detail=f"A chat can have at most {MAX_TAGS} tags")
    if not wanted:
        return []
    available = learner_contexts(db, org_id, user_id)
    unknown = [key for key in wanted if key not in available]
    if unknown:
        raise HTTPException(status_code=422, detail="That isn't something you can tag this chat with")
    return wanted


def starting_tags(db: Session, org_id: int, user_id: int, body: NewChatTags) -> list[str]:
    """The tags a new chat starts with: its room's (checked, CN-71) and the context it was started from (CN-75).

    The context a chat was started from is kept only when it is one of this learner's own; otherwise the chat starts
    Unfiled rather than failing, and it never tags a chat with someone else's plan (CN-74).
    """
    tags = checked_tags(db, org_id, user_id, body.contexts)
    start = (body.started_from or "").strip()
    if start and start not in tags and len(tags) < MAX_TAGS and start in learner_contexts(db, org_id, user_id):
        tags.append(start)
    return tags


def tag_with_context(db: Session, org_id: int, user_id: int, conversation_id: int, key: str) -> None:
    """Add one tag to a chat when the context is the learner's own and the chat doesn't have it yet (CN-75).

    For chats the server starts about a plan (Coach's session on it, the set-up's "Help me plan it"); the caller commits.
    """
    if key not in learner_contexts(db, org_id, user_id):
        return
    rows = db.exec(select(HubConversationContext).where(HubConversationContext.conversation_id == conversation_id)).all()
    if len(rows) >= MAX_TAGS or any(row.context_key == key for row in rows):
        return
    db.add(HubConversationContext(conversation_id=conversation_id, context_key=key))


def tag_new_chat(db: Session, conversation_id: int, keys: list[str]) -> None:
    for key in keys:
        db.add(HubConversationContext(conversation_id=conversation_id, context_key=key))


def _owned_chat(db: Session, conversation_uuid: str, org_id: int, user_id: int) -> HubConversation:
    require_org_membership(user_id, org_id, db)
    chat = db.exec(select(HubConversation).where(
        HubConversation.conversation_uuid == conversation_uuid,
        HubConversation.org_id == org_id,
        HubConversation.user_id == user_id,
    )).first()
    if chat is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return chat


def set_chat_tags(db: Session, conversation_uuid: str, org_id: int, user_id: int, keys: list[str]) -> dict:
    """Replace a chat's tags. The chat stays where it is; only which Coach rooms list it changes."""
    chat = _owned_chat(db, conversation_uuid, org_id, user_id)
    wanted = checked_tags(db, org_id, user_id, keys)
    existing = db.exec(select(HubConversationContext).where(HubConversationContext.conversation_id == chat.id)).all()
    keep = set(wanted)
    for row in existing:
        if row.context_key not in keep:
            db.delete(row)
    have = {row.context_key for row in existing}
    for key in wanted:
        if key not in have:
            db.add(HubConversationContext(conversation_id=int(chat.id), context_key=key))
    db.commit()
    available = learner_contexts(db, org_id, user_id)
    return {"conversation_uuid": chat.conversation_uuid, "contexts": [available[key] for key in wanted]}


def chat_tags(db: Session, conversation_ids: list[int]) -> dict[int, list[str]]:
    if not conversation_ids:
        return {}
    rows = db.exec(
        select(HubConversationContext)
        .where(HubConversationContext.conversation_id.in_(conversation_ids))  # type: ignore[attr-defined]
        .order_by(HubConversationContext.id)
    ).all()
    tags: dict[int, list[str]] = {}
    for row in rows:
        tags.setdefault(row.conversation_id, []).append(row.context_key)
    return tags


def _line(message: HubConversationMessage | None) -> dict | None:
    if message is None:
        return None
    text = f"Searched for “{message.content}”" if message.kind == "search" else message.content
    text = " ".join(text.split())
    return {"role": message.role, "text": text[:160]}


def _chat_summaries(db: Session, org_id: int, user_id: int, available: dict[str, dict]) -> list[dict]:
    chats = db.exec(
        select(HubConversation).where(
            HubConversation.org_id == org_id,
            HubConversation.user_id == user_id,
            HubConversation.archived_at.is_(None),  # type: ignore[union-attr]
        ).order_by(HubConversation.updated_at.desc()).limit(300)  # type: ignore[union-attr]
    ).all()
    ids = [int(chat.id) for chat in chats]
    if not ids:
        return []
    visible = (HubConversationMessage.conversation_id.in_(ids), HubConversationMessage.kind != STARTER_KIND)  # type: ignore[attr-defined]
    counts = dict(db.exec(
        select(HubConversationMessage.conversation_id, func.count(HubConversationMessage.id)).where(*visible)
        .group_by(HubConversationMessage.conversation_id)
    ).all())
    latest_sequence = (
        select(HubConversationMessage.conversation_id, func.max(HubConversationMessage.sequence).label("sequence"))
        .where(*visible).group_by(HubConversationMessage.conversation_id).subquery()
    )
    latest = {message.conversation_id: message for message in db.exec(
        select(HubConversationMessage).join(
            latest_sequence,
            (latest_sequence.c.conversation_id == HubConversationMessage.conversation_id)
            & (latest_sequence.c.sequence == HubConversationMessage.sequence),
        )
    ).all()}
    tags = chat_tags(db, ids)
    return [{
        "conversation_uuid": chat.conversation_uuid,
        "title": chat.title,
        "created_at": chat.created_at,
        "updated_at": chat.updated_at,
        "message_count": int(counts.get(int(chat.id), 0)),
        "latest": _line(latest.get(int(chat.id))),
        # Tags for contexts the learner no longer works in (a plan removed, a group left) are kept but not shown.
        "contexts": [available[key] for key in tags.get(int(chat.id), []) if key in available],
    } for chat in chats]


def coach_rooms(db: Session, org_id: int, user_id: int) -> dict:
    """CN-21: the learner's Coach rooms by context, newest activity first, then their Unfiled chats."""
    require_org_membership(user_id, org_id, db)
    available = learner_contexts(db, org_id, user_id)
    chats = _chat_summaries(db, org_id, user_id, available)
    rooms: dict[str, dict] = {}
    unfiled: list[dict] = []
    for chat in chats:  # newest first, so the first chat seen in a room is its newest
        if not chat["contexts"]:
            unfiled.append(chat)
            continue
        for context in chat["contexts"]:
            room = rooms.get(context["key"])
            if room is None:
                rooms[context["key"]] = {"context": context, "chat_count": 1, "updated_at": chat["updated_at"], "latest": chat["latest"], "latest_title": chat["title"]}
            else:
                room["chat_count"] += 1
    ordered = sorted(rooms.values(), key=lambda room: room["updated_at"] or datetime.min, reverse=True)
    return {"rooms": ordered, "unfiled": unfiled}


def coach_room(db: Session, org_id: int, user_id: int, key: str) -> dict:
    """CN-71: one context's Coach room and the chats it lists, newest first. Empty rooms exist too."""
    context = require_context(db, org_id, user_id, key)
    available = learner_contexts(db, org_id, user_id)
    chats = [chat for chat in _chat_summaries(db, org_id, user_id, available) if any(item["key"] == key for item in chat["contexts"])]
    return {"context": context, "chats": chats}


def available_tags(db: Session, org_id: int, user_id: int) -> list[dict]:
    require_org_membership(user_id, org_id, db)
    return list(learner_contexts(db, org_id, user_id).values())
