"""Making a goal with Coach in chat (CO-5, CH-60 to CH-64).

The learner asks Coach, from the tray anywhere in the app, to make a goal with them (CH-60). Coach
asks at most three short questions first, one per reply, each with choices the learner can tap or
answer in their own words (CH-61). Then it shows the whole goal as a draft: a name, stages and the
steps in each (CH-62). Nothing is made until the learner adds it, and Not now drops the draft. An
added goal is the learner's own goal, made of ordinary steps, in their current phase (CH-63). Asking
for changes makes a new draft that marks what changed, and Undo puts the earlier one back (CH-64).

Coach's two tools only ever write rows here; the goal itself is made by ``add_draft``, which the
learner's own button calls.
"""

from __future__ import annotations

from datetime import datetime
import json
from uuid import uuid4

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.goals import GoalCreate, GoalStage
from src.db.hub import HubConversation, HubConversationMessage, HubGoalDraft
from src.db.users import PublicUser

GOAL_QUESTION_TOOL = "ask_goal_question"
DRAFT_GOAL_TOOL = "draft_goal"
TOOLS = (GOAL_QUESTION_TOOL, DRAFT_GOAL_TOOL)
# The chat scopes that offer the tools: asking (questions still allowed) or drafting (draft only).
ASKING, DRAFTING = "goal_draft", "goal_draft_ready"
# The questions are used up and nothing is drafted yet: this reply must be the draft (CH-62).
DUE = "goal_draft_due"
# A whole goal in one tool call needs more room than a chat reply (CH-62).
DRAFT_OUTPUT_TOKENS = 2000
MAX_QUESTIONS, MAX_CHOICES = 3, 4
MAX_STAGES, MAX_STEPS = 5, 8
# What a drafted step asks the learner for, as parts of the one step kind (PN-10).
ASKS = {
    "nothing": [],
    "words": [{"key": "answer", "kind": "text", "label": "Your answer"}],
    "file": [{"key": "file", "kind": "file", "label": "Your file"}],
    "photo": [{"key": "photo", "kind": "photo", "label": "A photo"}],
    "check": [{"key": "done", "kind": "check", "label": "Done"}],
}
CLOSED = ("added", "dropped")


def _schema(properties: dict) -> dict:
    return {"type": "object", "properties": properties, "required": list(properties), "additionalProperties": False}


_QUESTION = _schema({
    "choices": {"type": "array", "minItems": 2, "maxItems": MAX_CHOICES, "items": {"type": "string"},
                "description": "Two to four short answers the learner can tap, a few words each. They can also answer in their own words."},
})
_DRAFT = _schema({
    "title": {"type": "string", "description": "The goal's name, short and in the learner's words."},
    "why": {"type": "string", "description": "Why it matters to them, one sentence in their voice; empty if they haven't said."},
    "stages": {"type": "array", "minItems": 1, "maxItems": MAX_STAGES, "items": _schema({
        "title": {"type": "string", "description": "A short stage name."},
        "steps": {"type": "array", "minItems": 1, "maxItems": MAX_STEPS, "items": _schema({
            "title": {"type": "string", "description": "A small, concrete step, starting with a verb."},
            "description": {"type": "string", "description": "One helpful sentence, or empty."},
            "asks": {"type": "string", "enum": list(ASKS), "description": "What finishing it takes: nothing (just do it), words (a written answer), file, photo, or check (tick it off)."},
        })},
    })},
    "change_note": {"type": "string", "description": "When this changes the draft already shown: what changed, in a few plain words ('the date, and one new step in stage 2'). Empty for a first draft."},
})


def goal_draft_tools(provider: str, scope_kind: str | None) -> list[dict]:
    """The tools for making a goal in chat. Once three questions are asked, or a draft is shown, only drafting is left (CH-61)."""
    definitions = []
    if scope_kind == ASKING:
        definitions.append((GOAL_QUESTION_TOOL, (
            "Only while making a goal the learner asked you to make with them, before the draft: your reply is one short question, "
            "and this adds the choices under it. One question per reply."
        ), _QUESTION))
    if scope_kind in (ASKING, DRAFTING, DUE):
        definitions.append((DRAFT_GOAL_TOOL, (
            "Show the whole goal as a draft the learner can add, change or drop, only when they asked you to make a goal with them. "
            "Nothing is made until they add it. Call it again with the whole goal when they ask for changes."
        ), _DRAFT))
    if provider == "anthropic":
        return [{"name": name, "description": description, "input_schema": schema} for name, description, schema in definitions]
    return [{"type": "function", "name": name, "description": description, "parameters": schema, "strict": True} for name, description, schema in definitions]


def _text(value, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def parse_goal_draft_call(name: str, arguments: dict) -> dict | None:
    """A cleaned question or draft from one of the tools; None when there's nothing usable."""
    if not isinstance(arguments, dict):
        return None
    if name == GOAL_QUESTION_TOOL:
        choices: list[str] = []
        for choice in arguments.get("choices") or []:
            label = _text(choice, 60)
            if label and label.casefold() not in {item.casefold() for item in choices}:
                choices.append(label)
        return {"type": "goal_question", "choices": choices[:MAX_CHOICES]} if len(choices) >= 2 else None
    if name != DRAFT_GOAL_TOOL:
        return None
    stages = []
    for raw in (arguments.get("stages") or [])[:MAX_STAGES]:
        if not isinstance(raw, dict) or not _text(raw.get("title"), 120):
            continue
        steps = [{
            "title": _text(step.get("title"), 200), "description": _text(step.get("description"), 400),
            "asks": step.get("asks") if step.get("asks") in ASKS else "nothing",
        } for step in (raw.get("steps") or [])[:MAX_STEPS] if isinstance(step, dict) and _text(step.get("title"), 200)]
        if steps:
            stages.append({"title": _text(raw["title"], 120), "steps": steps})
    title = _text(arguments.get("title"), 200)
    if not title or not stages:
        return None
    return {"type": "goal_draft", "title": title, "why": _text(arguments.get("why"), 400), "stages": stages,
            "change_note": _text(arguments.get("change_note"), 200)}


def _conversation(db: Session, conversation_uuid: str | None, org_id: int, user_id: int) -> HubConversation | None:
    if not conversation_uuid:
        return None
    return db.exec(select(HubConversation).where(
        HubConversation.conversation_uuid == conversation_uuid, HubConversation.org_id == org_id, HubConversation.user_id == user_id,
    )).first()


def _session_rows(db: Session, conversation_id: int) -> list[HubGoalDraft]:
    """This chat's rows since the last goal was added or dropped: the goal being made now."""
    rows = db.exec(select(HubGoalDraft).where(HubGoalDraft.conversation_id == conversation_id).order_by(HubGoalDraft.id)).all()
    last_closed = max((index for index, row in enumerate(rows) if row.status in CLOSED), default=-1)
    return list(rows[last_closed + 1:])


def _open_draft(rows: list[HubGoalDraft]) -> HubGoalDraft | None:
    return next((row for row in reversed(rows) if row.kind == "draft" and row.status == "open"), None)


def drafting(db: Session, conversation_uuid: str | None, org_id: int, user_id: int) -> dict:
    """The chat scope that picks Coach's goal tools, and what Coach is told about the goal being made."""
    conversation = _conversation(db, conversation_uuid, org_id, user_id)
    rows = _session_rows(db, int(conversation.id)) if conversation else []  # type: ignore[arg-type]
    asked = sum(1 for row in rows if row.kind == "question")
    draft = _open_draft(rows)
    lines = [
        "\n\n<goal_drafting>",
        "When the learner asks you to make a goal with them, make it here in the chat. Never draft a goal they didn't ask for, "
        "and never pick the goal for them: it's theirs. Ask at most three short questions first, one per reply, each with "
        f"{GOAL_QUESTION_TOOL}; ask only what you need. Then call {DRAFT_GOAL_TOOL} with the whole goal: two to four stages "
        "of a few small steps each. Say in a sentence what the draft is; nothing is made until they add it.",
        f"Questions asked for this goal so far: {min(asked, MAX_QUESTIONS)} of {MAX_QUESTIONS}.",
    ]
    if asked >= MAX_QUESTIONS and not draft:
        lines.append("Ask no more questions: show the draft now.")
    if draft:
        outline = {key: draft.document.get(key) for key in ("title", "why", "stages")}
        lines.append(f"The draft on screen now: {json.dumps(outline, ensure_ascii=False)}. When they ask for changes in their own "
                     f"words, call {DRAFT_GOAL_TOOL} again with the whole changed goal and a change_note. Ask no more questions.")
    lines.append("</goal_drafting>")
    scope = DRAFTING if draft else DUE if asked >= MAX_QUESTIONS else ASKING
    return {"scope": scope, "context": "\n".join(lines)}


def required_tool(scope_kind: str | None) -> str | None:
    """The tool a reply must call: once the questions are used up, the next reply is the draft, never a fourth question
    or the goal written out in prose (CH-61, CH-62)."""
    return DRAFT_GOAL_TOOL if scope_kind == DUE else None


def _names(tools: list[dict]) -> set[str]:
    return {str(tool.get("name") or "") for tool in tools}


def answer_budget(configured: int, tools: list[dict]) -> int:
    """The answer budget, raised while Coach can write a whole goal in one tool call (CH-62)."""
    return max(int(configured), DRAFT_OUTPUT_TOKENS) if DRAFT_GOAL_TOOL in _names(tools) else int(configured)


def forced_tool(tools: list[dict], scope_kind: str | None) -> str | None:
    """The tool this reply must call, when it is on offer."""
    name = required_tool(scope_kind)
    return name if name and name in _names(tools) else None


def fallback_reply(operations) -> str:
    """What Coach says when it only called a tool and wrote nothing: the card speaks for itself, so a line introducing
    it is enough. Without this a draft with no words around it failed the whole turn (CH-62)."""
    kinds = {operation.get("type") for operation in operations or () if isinstance(operation, dict)}
    if "goal_draft" in kinds:
        return "Here's a draft of your goal. Nothing is made until you add it, and you can change anything first."
    if kinds - {"goal_question"}:
        return "Here's what I'd suggest. Nothing changes until you add it."
    return ""


def _changes(before: dict | None, after: dict) -> dict:
    """What a changed draft changed, by stage (CH-64): new stages, and how many steps are new in each."""
    if not before:
        return {}
    old = {stage["title"].casefold(): {step["title"].casefold() for step in stage["steps"]} for stage in before.get("stages") or []}
    stages = []
    for stage in after["stages"]:
        titles = old.get(stage["title"].casefold())
        new_steps = len(stage["steps"]) if titles is None else sum(1 for step in stage["steps"] if step["title"].casefold() not in titles)
        removed = 0 if titles is None else len(titles - {step["title"].casefold() for step in stage["steps"]})
        stages.append({"new_stage": titles is None, "new_steps": new_steps, "changed": titles is None or bool(new_steps or removed)})
    return {"title": after["title"] != before.get("title"), "stages": stages, "removed_stages": max(0, len(old) - sum(
        1 for stage in after["stages"] if stage["title"].casefold() in old))}


def record_goal_draft(db: Session, *, org_id: int, user_id: int, message_uuid: str, operations) -> dict | None:
    """Keep the question or draft Coach just showed. A fourth question, or a question once a draft is shown, is left out (CH-61)."""
    found = [operation for operation in operations or () if isinstance(operation, dict) and operation.get("type") in {"goal_question", "goal_draft"}]
    if not found:
        return None
    message = db.exec(select(HubConversationMessage).where(HubConversationMessage.message_uuid == message_uuid)).first()
    conversation = db.get(HubConversation, message.conversation_id) if message else None
    if not message or not conversation or conversation.user_id != user_id or conversation.org_id != org_id:
        return None
    rows = _session_rows(db, int(conversation.id))  # type: ignore[arg-type]
    current = _open_draft(rows)
    draft = next((operation for operation in found if operation["type"] == "goal_draft"), None)
    now = datetime.utcnow()
    common = {"draft_uuid": f"hub_goal_draft_{uuid4().hex}", "org_id": org_id, "user_id": user_id, "conversation_id": int(conversation.id),  # type: ignore[arg-type]
              "message_id": int(message.id), "created_at": now, "updated_at": now}  # type: ignore[arg-type]
    if draft:
        document = {key: draft[key] for key in ("title", "why", "stages", "change_note")}
        if current:
            current.status, current.updated_at = "replaced", now
            db.add(current)
        row = HubGoalDraft(**common, kind="draft", document=document, changes=_changes(current.document if current else None, document),
                           previous_id=current.id if current else None, status="open")
    elif current is None and sum(1 for item in rows if item.kind == "question") < MAX_QUESTIONS:
        row = HubGoalDraft(**common, kind="question", document={"choices": found[0]["choices"]}, status="asked")
    else:
        return None
    db.add(row)
    db.commit()
    db.refresh(row)
    return draft_dict(db, row)


def _phase(db: Session, user_id: int) -> str | None:
    from src.services.life_plans.plans import headed

    return ((headed(db, user_id) or {}).get("now") or {}).get("title")


def draft_dict(db: Session, row: HubGoalDraft) -> dict:
    if row.kind == "question":
        return {"draft_uuid": row.draft_uuid, "kind": "question", "status": row.status, "choices": list(row.document.get("choices") or [])}
    changes = row.changes or {}
    marks = changes.get("stages") or []
    goal_uuid = None
    if row.goal_id:
        from src.db.goals import Goal

        goal = db.get(Goal, row.goal_id)
        goal_uuid = goal.goal_uuid if goal else None
    return {
        "draft_uuid": row.draft_uuid, "kind": "draft", "status": row.status,
        "title": row.document.get("title") or "", "why": row.document.get("why") or "",
        "stages": [{**stage, **(marks[index] if index < len(marks) else {"new_stage": False, "new_steps": 0, "changed": False})}
                   for index, stage in enumerate(row.document.get("stages") or [])],
        "changed": bool(changes), "title_changed": bool(changes.get("title")), "change_note": row.document.get("change_note") or "",
        "can_undo": row.status == "open" and row.previous_id is not None,
        "phase": _phase(db, row.user_id) if row.status == "open" else None, "goal_uuid": goal_uuid,
    }


def drafts_by_message(db: Session, message_ids: list[int]) -> dict[int, dict]:
    """The question or draft each assistant message showed, for the chat history."""
    if not message_ids:
        return {}
    rows = db.exec(select(HubGoalDraft).where(HubGoalDraft.message_id.in_(message_ids)).order_by(HubGoalDraft.id)).all()  # type: ignore[union-attr]
    return {int(row.message_id): draft_dict(db, row) for row in rows}


def _owned(db: Session, user: PublicUser, org_id: int, draft_uuid: str) -> HubGoalDraft:
    row = db.exec(select(HubGoalDraft).where(HubGoalDraft.draft_uuid == draft_uuid, HubGoalDraft.kind == "draft")).first()
    # Someone else's draft is not found, never "forbidden": its existence isn't theirs to learn.
    if row is None or row.user_id != user.id or row.org_id != org_id:
        raise HTTPException(status_code=404, detail="Draft not found")
    return row


def _require_open(row: HubGoalDraft) -> None:
    if row.status != "open":
        raise HTTPException(status_code=409, detail="This draft has already been added, dropped or replaced")


def add_draft(db: Session, user: PublicUser, org_id: int, draft_uuid: str) -> dict:
    """Make the learner's own goal from the draft, in their current phase, of ordinary steps (CH-62, CH-63)."""
    from src.services.goals import check_ins
    from src.services.goals.goals import new_personal_goal
    from src.services.goals.issue import build_step

    row = _owned(db, user, org_id, draft_uuid)
    _require_open(row)
    document = row.document
    goal = new_personal_goal(db, user, GoalCreate(title=document["title"], description=document.get("why") or "", org_id=org_id))
    # A goal in no phase follows the learner's current one, so it is left out of every phase's list.
    starter = db.exec(select(GoalStage).where(GoalStage.goal_id == goal.id)).first()
    if starter:
        db.delete(starter)
        db.flush()
    now = datetime.utcnow()
    for position, spec in enumerate(document["stages"]):
        stage = GoalStage(stage_uuid=f"goal_stage_{uuid4()}", goal_id=int(goal.id), position=position, title=spec["title"],  # type: ignore[arg-type]
                          creation_date=now, update_date=now)
        db.add(stage)
        db.flush()
        for index, step in enumerate(spec["steps"]):
            build_step(db, goal, stage, {"type": "step", "title": step["title"], "description": step.get("description") or "",
                                         "config": {"parts": ASKS.get(step.get("asks"), [])}}, index)
    check_ins.due_soon(db, goal, check_ins.FIRST_CHECK_IN)
    row.status, row.goal_id, row.updated_at = "added", goal.id, now
    db.add(row)
    db.commit()
    db.refresh(row)
    return draft_dict(db, row)


def drop_draft(db: Session, user: PublicUser, org_id: int, draft_uuid: str) -> dict:
    """Not now: the draft goes, and nothing was made (CH-62)."""
    row = _owned(db, user, org_id, draft_uuid)
    _require_open(row)
    row.status, row.updated_at = "dropped", datetime.utcnow()
    db.add(row)
    db.commit()
    return draft_dict(db, row)


def undo_change(db: Session, user: PublicUser, org_id: int, draft_uuid: str) -> dict:
    """Undo that change: the draft before it is the one on screen again (CH-64)."""
    row = _owned(db, user, org_id, draft_uuid)
    _require_open(row)
    previous = db.get(HubGoalDraft, row.previous_id) if row.previous_id else None
    if previous is None or previous.user_id != user.id:
        raise HTTPException(status_code=409, detail="There's no earlier draft to go back to")
    now = datetime.utcnow()
    row.status, row.updated_at = "undone", now
    previous.status, previous.updated_at = "open", now
    db.add(row)
    db.add(previous)
    db.commit()
    db.refresh(previous)
    return draft_dict(db, previous)
