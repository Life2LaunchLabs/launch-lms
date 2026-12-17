"""What the Coach sandbox shows (CO-10 R5, R7, R10): the scenario, the log and the session's numbers.

Everything about the learner is read from the sandbox's own copy (the demo session's namespace), as
that learner, so the sandbox never reads a real learner's data (R12).
"""

import json
from datetime import datetime

from sqlmodel import Session, select

from src.db.demo import DemoSession

KNOWS_LIMIT = 4000
PAGES_KEY = "coach_sandbox:pages:{}"


def copy_session(session: DemoSession) -> Session:
    from src.core.events.database import engine
    from src.services.demo.namespaces import visitor_session

    return visitor_session(engine, session.namespace, session.id)


def _org_id(db: Session) -> int | None:
    from src.services.orgs.owner import owner_org

    org = owner_org(db)
    return int(org.id) if org and org.id else None


def _readable(context: dict) -> str:
    """What Coach knows, as lines an admin can read."""
    lines = []
    who, doing = context.get("who") or {}, context.get("doing") or {}
    for key, label in (("headline", "Headline"), ("bio", "Bio"), ("location", "Lives in")):
        if who.get(key):
            lines.append(f"{label}: {who[key]}")
    for key, label in (("strengths", "Strengths"), ("values", "Values")):
        if who.get(key):
            lines.append(f"{label}: {', '.join(who[key])}")
    for item in who.get("now") or []:
        lines.append(f"Now: {item.get('title', '')}{' at ' + item['where'] if item.get('where') else ''}")
    for item in who.get("projects") or []:
        lines.append(f"Project: {item.get('title', '')}")
    for label, value in (who.get("details") or {}).items():
        lines.append(f"{label}: {value}")
    if who.get("hard_about_planning"):
        lines.append(f"Finds planning hard: {', '.join(who['hard_about_planning'])}")
    for goal in doing.get("goals") or []:
        lines.append(f"Goal: {goal.get('title', '')} ({goal.get('progress', '')})")
        for step in goal.get("next_steps") or []:
            lines.append(f"  Next: {step}")
    for goal in doing.get("finished") or []:
        lines.append(f"Finished: {goal.get('title', '')}")
    return "\n".join(lines)


def _activities(db: Session, user_id: int, org_slug: str) -> list[dict]:
    """The learner's coach activities, for the context picker (R5). Each opens full screen."""
    from src.db.goals import Goal, GoalStatus, GoalStep

    goals = db.exec(select(Goal).where(Goal.subject_user_id == user_id, Goal.status == GoalStatus.ACTIVE)).all()
    places = []
    for goal in goals:
        steps = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.type == "activity").order_by(GoalStep.position)).all()  # type: ignore[arg-type]
        for step in steps:
            if (step.config or {}).get("coach"):
                places.append({"kind": "activity", "title": step.title, "detail": goal.title,
                               "path": f"/orgs/{org_slug}/plans/{goal.goal_uuid}/steps/{step.step_uuid}/activity"})
    return places[:20]


def scenario(session: DemoSession, hint) -> dict:
    """R5: the learner, what Coach knows about them, the place and what Coach sees there."""
    from src.db.users import User
    from src.services.coach.learner import learner_context
    from src.services.goals.coach_context import page_context
    from src.services.orgs.owner import owner_org

    with copy_session(session) as db:
        user = db.get(User, session.pilot_user_id)
        org = owner_org(db)
        org_id = int(org.id) if org and org.id else None
        knows = _readable(learner_context(db, org_id, user.id)) if user and org_id else ""
        seen = page_context(db, org_id, user.id, hint) if user and org_id and hint is not None else {"receipt": {"status": "off"}, "facts": []}
        facts = json.dumps(seen["facts"], ensure_ascii=False, indent=1, default=str) if seen["facts"] else ""
        return {
            "learner": {
                "user_id": user.id if user else None, "first_name": user.first_name if user else "", "last_name": user.last_name if user else "",
                "avatar_image": (user.avatar_image or "") if user else "",
                "knows": knows[:KNOWS_LIMIT], "knows_chars": len(knows), "knows_limit": KNOWS_LIMIT,
            },
            "context": {
                "status": "ready" if seen["receipt"].get("status") == "ready" else "not_set_up",
                "page_path": getattr(hint, "page_path", None), "page_title": getattr(hint, "page_title", None),
                "facts": facts, "facts_chars": len(facts),
            },
            "places": [
                {"kind": "page", "title": "Home", "detail": "Where the learner starts", "path": "/"},
                {"kind": "page", "title": "Plans", "detail": "The learner's goals", "path": "/plans"},
                *(_activities(db, user.id, org.slug) if user and org else []),
            ],
        }


def _replies(db: Session, user_id: int) -> list[dict]:
    from src.db.hub import HubConversation, HubConversationMessage

    rows = db.exec(
        select(HubConversationMessage, HubConversation)
        .join(HubConversation, HubConversation.id == HubConversationMessage.conversation_id)
        .where(HubConversation.user_id == user_id, HubConversationMessage.role == "assistant")
        .order_by(HubConversationMessage.created_at, HubConversationMessage.id)  # type: ignore[arg-type]
    ).all()
    replies = []
    for number, (message, conversation) in enumerate(((m, c) for m, c in rows if m.coach_trace), start=1):
        trace = message.coach_trace or {}
        replies.append({
            "number": number, "message_uuid": message.message_uuid, "conversation_uuid": conversation.conversation_uuid,
            "conversation_title": conversation.title, "at": message.created_at, "text": (message.content or "")[:280],
            "agent": trace.get("agent"), "playbooks": trace.get("playbooks") or [], "tools": trace.get("tools") or [],
            "face": trace.get("face") or {"emote": message.emote}, "model": message.model,
            "input_tokens": message.input_tokens or 0, "output_tokens": message.output_tokens or 0, "ms": trace.get("ms"),
        })
    return replies


def log(session: DemoSession) -> dict:
    """R7, R10: one row per Coach reply, grouped per chat by the web."""
    with copy_session(session) as db:
        return {"replies": _replies(db, int(session.pilot_user_id or 0))}


def _redis():
    from src.services.coach.memory_after_reply import _redis as client

    return client()


def note_page(session: DemoSession, path: str, title: str = "") -> None:
    """Pages the learner visited in the sandbox (R10), kept a day in Redis; without Redis there is no list."""
    try:
        client = _redis()
        if client is None:
            return
        key = PAGES_KEY.format(session.id)
        client.rpush(key, json.dumps({"path": path[:300], "title": title[:200], "at": datetime.utcnow().isoformat() + "Z"}))
        client.ltrim(key, -200, -1)
        client.expire(key, 60 * 60 * 24)
    except Exception:  # noqa: BLE001  # a page list is never worth failing a call
        return


def _pages(session: DemoSession) -> list[dict]:
    try:
        client = _redis()
        raw_items = (client.lrange(PAGES_KEY.format(session.id), 0, -1) or []) if client is not None else []
    except Exception:  # noqa: BLE001
        raw_items = []
    seen, pages = set(), []
    for raw in raw_items:
        item = json.loads(raw)
        if item["path"] not in seen:
            seen.add(item["path"])
            pages.append(item)
    return pages


def summary(session: DemoSession) -> dict:
    """R10: time, messages, cost and tokens, then agents used, tool calls and pages visited."""
    from src.services.coach.prices import cost_of

    with copy_session(session) as db:
        replies = _replies(db, int(session.pilot_user_id or 0))
    agents: dict[str, dict] = {}
    for reply in replies:
        agent = reply["agent"] or {}
        if agent:
            row = agents.setdefault(agent["agent_uuid"], {**agent, "replies": 0})
            row["replies"] += 1
    tools: dict[str, int] = {}
    for reply in replies:
        for tool in reply["tools"]:
            tools[tool["name"]] = tools.get(tool["name"], 0) + 1
    cost = sum(cost_of(reply["model"], reply["input_tokens"], reply["output_tokens"]) for reply in replies)
    return {
        "started_at": session.created_at.isoformat() + "Z", "minutes": max(0, int((datetime.utcnow() - session.created_at).total_seconds() // 60)),
        "messages": len(replies), "input_tokens": sum(reply["input_tokens"] for reply in replies),
        "output_tokens": sum(reply["output_tokens"] for reply in replies), "cost": round(cost, 4),
        "agents": list(agents.values()), "tools": [{"name": name, "count": count} for name, count in sorted(tools.items())],
        "pages": _pages(session),
    }
