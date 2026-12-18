"""Coach's platform policy: knowledge, routines, abilities and models.

Admins edit it on Platform › Coach. Everything Coach runs reads it through ``runtime()``, which
returns a plain snapshot (from the control database in a demo, since demos never copy platform
settings). The rules Launch LMS owns in code (tool contracts, output formats, the never-create-a-goal
rule) aren't editable, but ``built_in_rules()`` shows them so nothing that shapes Coach is hidden.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from uuid import uuid4

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.coach import (
    TIERS, CoachOrder, CoachPlaybook, CoachPlaybookWrite, CoachPolicy, CoachPolicyUpdate, CoachProviderKey, CoachRelease,
    CoachModelSettings,
)
from src.db.users import PublicUser
from src.db.coach import CoachAgent
from src.services.coach import agent_store, emotes, playbook_match
from src.services.coach.agent_store import POLICY_ID
from src.services.coach.keys import decrypt_api_key, key_dict, list_keys

# The playbooks a new platform starts with. The method is an always-on playbook like any other.
DEFAULT_METHOD = """# How Coach coaches

You are Coach, the Life2Launch learning coach. Help a learner clarify goals, consider realistic next steps, and reflect on tradeoffs.

## Voice

Warm, concise and practical. Ask at most one useful follow-up question at a time.

## Next steps

When a Life2Launch surface would materially help the learner continue, suggest one relevant learner-controlled action after giving useful advice.

## Honesty

Don't claim to have searched Life2Launch resources, accessed private data, remembered earlier sessions, navigated, or changed anything unless the application-provided context establishes it.
"""

SAFETY_PLAYBOOK = """Don't present medical, legal, financial, or crisis guidance as professional advice. Encourage the learner to reach appropriate qualified or emergency help when they need it, and a trusted adult when something feels unsafe."""

SEED_PLAYBOOKS = (("Method", DEFAULT_METHOD), ("Safety", SAFETY_PLAYBOOK))

# Routine instructions a new platform starts with: the voice the note and story writers used before routines existed.
SEED_ROUTINES = {
    "goal_check_in": 'Write in a warm, plain voice, speaking to the learner as "you". Notice; never nag, guilt or pressure.',
    "goal_finished": "Plain words; no exclamation marks, no clichés.",
}

# (key, group, label, detail); every ability starts on. Groups read top to bottom on the Abilities tab.
ABILITY_GROUPS = (
    ("reads", "What Coach reads"),
    ("chat", "In the Coach chat"),
    ("own", "On its own"),
)
ABILITIES = (
    ("read_page", "reads", "The page the learner is on", "The goal in view, its stages and steps, and the learner's saved answers. Never reviewer or staff notes, files, or other people on a goal."),
    ("read_portfolio", "reads", "Who the learner is", "Their portfolio (headline, bio, strengths, values, what they do now and their projects) and your learner details."),
    ("read_goals", "reads", "What the learner is working on", "Their own active goals here and personal ones, with progress and next steps, and the last few they finished."),
    ("read_memory", "reads", "What it remembers about the learner", "Saved memories, which the learner can see and edit in Account › Memory."),
    ("read_resources", "reads", "Organization resources", "Courses, badges and other resources the learner can open."),
    ("open_pages", "chat", "Offer to open a page", "A button under a reply that takes the learner somewhere in the app."),
    ("ask_questions", "chat", "Ask quick questions", "Tap-to-answer question sets under a reply."),
    ("plan_goals", "chat", "Plan a goal with the learner", "Suggests stages and steps as quiet lines on the goal page. The learner keeps or drops each one."),
    ("remember", "chat", "Remember what the learner shares", "Saves memories from the learner's messages, when the learner has memory turned on."),
    ("first_look", "own", "Take a first look at new goals", "Soon after a goal is created: a note on its Coach bar saying what Coach sees and what it would talk through first, and a few suggested steps, each with a short why. The learner keeps or drops each one."),
    ("goal_notes", "own", "Leave notes on goals", "Check-ins that show on a goal's Coach bar."),
    ("finish_story", "own", "Write the finish story", "The opening and closing lines of a finished goal's story. When off, the story uses fixed wording."),
)
ABILITY_KEYS = {item[0] for item in ABILITIES}

# Moments Coach acts on. Each has one routine: instructions and a tier. The output each moment produces is fixed in code.
TRIGGERS = {
    "learner_message": {"label": "The learner sends a message", "detail": "Added to every reply in the Coach chat.", "tier": "standard"},
    "planning_session": {"label": "The learner plans a goal with Coach", "detail": "Added while Coach and the learner plan a goal together on the goal page.", "tier": "standard"},
    "goal_created": {"label": "A goal is created", "detail": "Coach takes a first look: a note on the goal's Coach bar, a plan for the first conversation and a few suggested steps. It looks again if the learner changes the goal before opening the note.", "tier": "standard"},
    "goal_check_in": {"label": "The learner comes back and a check-in is due", "detail": "A check-in comes due weekly or monthly on the learner's cadence, and after a stage is finished. It runs when the learner next opens their plans, catching up on what happened while they were away. Coach leaves up to three notes on the goal's Coach bar.", "tier": "standard"},
    "goal_finished": {"label": "A goal is finished", "detail": "Coach writes the opening and closing lines of the finish story.", "tier": "standard"},
}
TIER_ORDER = {tier: index for index, tier in enumerate(TIERS)}
TIER_USES = {"fast": "Remembering what the learner shares"}

# Playbook matching by meaning (CO-11): services/coach/playbook_match.py. Tags and the top-2 rule are gone.
MAX_KNOWLEDGE_CHARS = playbook_match.DEFAULT_MAX_CHARS


@dataclass(frozen=True)
class CoachModel:
    provider: str
    api_key: str
    model: str
    settings: dict


@dataclass(frozen=True)
class CoachRuntime:
    """The policy as Coach uses it, detached from any database session."""

    enabled: bool
    abilities: dict[str, bool]
    tiers: dict[str, dict]
    keys: dict[str, tuple[str, str]] = field(default_factory=dict)
    playbooks: tuple[dict, ...] = ()
    # {trigger: {"instructions", "tier"}} for every trigger.
    routines: dict[str, dict] = field(default_factory=dict)
    # {"min_similarity", "max_chars"} (CO-11).
    matching: dict = field(default_factory=lambda: playbook_match.matching_settings(None))
    # DEV-381: what Coach is told about each tool, and when it picks each reply face.
    tool_instructions: dict[str, str] = field(default_factory=dict)
    face_rules: dict[str, str] = field(default_factory=dict)

    def can(self, ability: str) -> bool:
        return bool(self.abilities.get(ability, True))

    def model(self, tier: str) -> CoachModel:
        """The model a tier runs on. A tier with no key falls back to Standard. Raises RuntimeError when none is set up."""
        for name in (tier, "standard"):
            config = self.tiers.get(name) or {}
            key = self.keys.get(config.get("key_uuid") or "")
            if key and (config.get("model") or "").strip():
                provider, ciphertext = key
                return CoachModel(provider, decrypt_api_key(ciphertext), config["model"].strip(), {**CoachModelSettings().model_dump(), **(config.get("settings") or {})})
        raise RuntimeError("Coach is not configured or enabled.")

    def tier_for(self, trigger: str) -> str:
        """The tier the trigger's routine runs on."""
        return (self.routines.get(trigger) or {}).get("tier") or TRIGGERS[trigger]["tier"]

    def _matchable(self) -> tuple[dict, ...]:
        return tuple(book for book in self.playbooks if not book.get("moment"))

    def knowledge(self, query: str = "") -> str:
        """Always-on playbooks, then the ones whose Use when is closest in meaning to the query (CO-11). Records the reply's trace."""
        chosen = playbook_match.choose(self._matchable(), query, self.matching)
        playbook_match.start_trace(chosen)
        return "\n\n".join(playbook_match.playbook_text(item["book"]) for item in chosen)

    def search_playbooks(self, query: str) -> list[dict]:
        """search_playbooks (CO-11 R6): the On playbooks closest in meaning, recorded on the reply's trace."""
        results = playbook_match.search(self._matchable(), query)
        playbook_match.note_search(query, results)
        return results

    def instructions(self, *triggers: str, query: str = "", contract: str = "") -> str:
        """Coach's system instructions: matching knowledge, the triggers' routines, then any fixed output contract."""
        parts = []
        knowledge = self.knowledge(query)
        if knowledge:
            parts.append(f"<coach_knowledge>\nPlaybooks from the coaching team. Follow them where they apply.\n\n{knowledge}\n</coach_knowledge>")
        for trigger in triggers:
            for book in self.playbooks:
                if book.get("moment") == trigger and book["body"].strip():  # a chat routine that became a playbook (CO-9 R8)
                    parts.append(playbook_match.playbook_text(book))
            instructions = ((self.routines.get(trigger) or {}).get("instructions") or "").strip()
            if instructions:
                parts.append(f"<coach_routine when=\"{TRIGGERS[trigger]['label']}\">\n{instructions}\n</coach_routine>")
        tools = [f"<tool name=\"{key}\">\n{text}\n</tool>" for key, text in self.tool_instructions.items() if text and self.can(key)]
        if tools:
            parts.append("<coach_tools>\nHow to use your tools.\n\n" + "\n".join(tools) + "\n</coach_tools>")
        if contract.strip():
            parts.append(contract.strip())
        return "\n\n".join(parts)


def draft_snapshot(db: Session, agent: CoachAgent | None = None) -> dict:
    """An agent's unsaved working copy (the live agent's by default): what its next version will freeze."""
    agent = agent or agent_store.live_agent(db)
    settings = agent.settings or {}
    return {
        "abilities": _abilities(settings),
        "tiers": dict(settings.get("tiers") or {}),
        "playbooks": [{key: value for key, value in _playbook_dict(book).items() if key != "updated_at"} for book in agent_store.playbooks_of(db, agent)],
        "routines": routines_of(settings.get("routines") or {}),
        "matching": playbook_match.matching_settings(settings.get("matching")),
        "face": settings.get("face"),
        "tool_instructions": tool_instructions_of(settings),
        "face_rules": face_rules_of(settings),
    }


def tool_instructions_of(settings: dict | None) -> dict[str, str]:
    saved = (settings or {}).get("tool_instructions") or {}
    return {key: text.strip() for key, text in saved.items() if key in ABILITY_KEYS and isinstance(text, str) and text.strip()}


def face_rules_of(settings: dict | None) -> dict[str, str]:
    saved = (settings or {}).get("face_rules") or {}
    return {face: " ".join(text.split()) for face, text in saved.items() if face in emotes.FACE_RULES and isinstance(text, str) and text.strip()}


def routines_of(saved: dict) -> dict[str, dict]:
    """Every trigger's routine, with the trigger's default tier where none is saved."""
    routines = {}
    for trigger, value in TRIGGERS.items():
        item = saved.get(trigger) or {}
        tier = item.get("tier") if item.get("tier") in TIER_ORDER else value["tier"]
        routines[trigger] = {"instructions": (item.get("instructions") or "").strip(), "tier": tier}
    return routines


def live_snapshot(db: Session, policy: CoachPolicy | None = None) -> dict:
    """The live agent's current version, or its working copy on a platform that has never saved one."""
    policy = policy or db.get(CoachPolicy, POLICY_ID)
    release = db.get(CoachRelease, policy.live_release_id) if policy and policy.live_release_id else None
    return agent_store.normalized(dict(release.snapshot)) if release else draft_snapshot(db)


def runtime_from(db: Session, snapshot: dict, enabled: bool) -> CoachRuntime:
    snapshot = agent_store.normalized(snapshot)
    saved = snapshot.get("abilities") or {}
    books = [book for book in snapshot.get("playbooks") or [] if book.get("enabled", True)]  # an Off playbook never reaches Coach
    vectors = playbook_match.stored_vectors(db, [book["used_when"] for book in books if not book.get("always") and not book.get("moment") and book.get("used_when")])
    return CoachRuntime(
        enabled=enabled,
        abilities={key: bool(saved.get(key, True)) for key in ABILITY_KEYS},
        tiers=dict(snapshot.get("tiers") or {}),
        keys={key.key_uuid: (key.provider, key.ciphertext) for key in db.exec(select(CoachProviderKey)).all()},
        playbooks=tuple(
            {"playbook_uuid": book.get("playbook_uuid", ""), "title": book["title"], "used_when": book["used_when"], "body": book["body"],
             "always": book["always"], "enabled": True, "moment": book.get("moment"), "vector": vectors.get(book.get("used_when") or "")}
            for book in books
        ),
        routines=routines_of(snapshot.get("routines") or {}),
        matching=playbook_match.matching_settings(snapshot.get("matching")),
        tool_instructions=tool_instructions_of(snapshot),
        face_rules=emotes.face_rules(face_rules_of(snapshot)),
    )


def _load(db: Session) -> CoachRuntime:
    from src.services.coach.sandbox import runtime_agent

    agent = runtime_agent(db)
    if agent is not None:
        # The Coach sandbox (CO-10): the agent being tried, unsaved changes included, on even while Coach is off for learners.
        return runtime_from(db, draft_snapshot(db, agent), True)
    policy = db.get(CoachPolicy, POLICY_ID)
    return runtime_from(db, live_snapshot(db), bool(policy and policy.enabled))


def draft_runtime(db: Session, agent: CoachAgent | None = None) -> CoachRuntime:
    """Coach as an agent's working copy would run it (the live agent's by default), for trying it before it is saved."""
    policy = db.get(CoachPolicy, POLICY_ID)
    return runtime_from(db, draft_snapshot(db, agent), bool(policy and policy.enabled))


def runtime(db: Session) -> CoachRuntime:
    from src.services.demo.providers import platform_read

    return platform_read(db, _load)


def _abilities(settings: dict | None) -> dict[str, bool]:
    saved = (settings or {}).get("abilities") or {}
    return {key: bool(saved.get(key, True)) for key in ABILITY_KEYS}


# Admin -------------------------------------------------------------------


def seed_defaults(db: Session) -> None:
    """Give a new platform the starting playbooks and routines. Existing platforms got them from their migrations."""
    if db.get(CoachPolicy, POLICY_ID) is not None:
        return
    db.add(CoachPolicy(id=POLICY_ID))
    db.commit()
    agent = agent_store.live_agent(db, create=True)
    agent_store.save_settings(db, agent, None, routines={trigger: {"instructions": text} for trigger, text in SEED_ROUTINES.items()})
    for position, (title, body) in enumerate(SEED_PLAYBOOKS):
        db.add(CoachPlaybook(playbook_uuid=f"coach_playbook_{uuid4().hex}", title=title, used_when="Every conversation", body=body, always=True, position=position, agent_id=agent.id))
    db.commit()
    from src.services.coach.releases import release

    release(db, None, note="The starting policy")


def _policy(db: Session) -> CoachPolicy:
    policy = db.get(CoachPolicy, POLICY_ID)
    if policy is None:
        policy = CoachPolicy(id=POLICY_ID)
    return policy


def built_in_rules() -> list[dict]:
    from src.services.coach.app_notes import APP_NOTES
    from src.services.goals.check_ins import NOTE_WRITER_INSTRUCTIONS
    from src.services.goals.story import STORY_WRITER_INSTRUCTIONS
    from src.services.hub_actions import CAPABILITY_POLICY_INSTRUCTIONS
    from src.services.hub_advisor import PLANNING_SESSION_RULES, REPLY_RULES

    return [
        {"title": "Every reply", "text": REPLY_RULES.strip()},
        {"title": "Suggested actions", "text": CAPABILITY_POLICY_INSTRUCTIONS.strip()},
        {"title": "Planning sessions", "text": PLANNING_SESSION_RULES.strip()},
        {"title": "Check-in notes (output format)", "text": NOTE_WRITER_INSTRUCTIONS.strip()},
        {"title": "Finish story (output format)", "text": STORY_WRITER_INSTRUCTIONS.strip()},
        *({"title": f"App note: {note.title} (added when a message mentions it)", "text": note.text} for note in APP_NOTES),
    ]


def _tiers_view(db: Session, tiers: dict) -> dict:
    keys = {key.key_uuid: key for key in list_keys(db)}
    view = {}
    for tier in TIERS:
        saved = (tiers or {}).get(tier) or {}
        key = keys.get(saved.get("key_uuid") or "")
        view[tier] = {
            "key_uuid": key.key_uuid if key else "", "provider": key.provider if key else None,
            "model": saved.get("model") or "", "settings": {**CoachModelSettings().model_dump(), **(saved.get("settings") or {})},
        }
    return view


def _playbook_dict(book: CoachPlaybook) -> dict:
    return {
        "playbook_uuid": book.playbook_uuid, "title": book.title, "used_when": book.used_when, "body": book.body,
        "always": book.always, "enabled": book.enabled, "moment": book.moment, "updated_at": book.updated_at,
    }


def policy_view(db: Session, agent: CoachAgent | None = None) -> dict:
    """Coach as an agent's pages show it: the agent's working copy plus what is platform-wide (on/off, keys)."""
    from src.services.coach import agents, releases

    policy = _policy(db)
    agent = agent or agent_store.live_agent(db)
    settings = agent.settings or {}
    abilities = _abilities(settings)
    tools = tool_instructions_of(settings)
    return {
        "agent": agents.agent_card(db, agent),
        "enabled": policy.enabled,
        "ability_groups": [{"key": key, "label": label} for key, label in ABILITY_GROUPS],
        "abilities": [{"key": key, "group": group, "label": label, "detail": detail, "enabled": abilities[key], "instructions": tools.get(key, "")} for key, group, label, detail in ABILITIES],
        "face_rules": emotes.face_rules(face_rules_of(settings)),
        "tiers": _tiers_view(db, settings.get("tiers") or {}),
        "tier_uses": _tier_uses(db, agent),
        "keys": [key_dict(key) for key in list_keys(db)],
        "triggers": [{"key": key, **value} for key, value in TRIGGERS.items()],
        "routines": routines_of(settings.get("routines") or {}),
        "playbooks": _with_changed(db, agent, [_playbook_dict(item) for item in agent_store.playbooks_of(db, agent)]),
        "matching": playbook_match.matching_settings(settings.get("matching")),
        "face": settings.get("face"),
        "built_in_rules": built_in_rules(),
        "release": releases.summary(db, agent),
        "updated_at": agent.updated_at,
    }


def _with_changed(db: Session, agent: CoachAgent, books: list[dict]) -> list[dict]:
    """Each playbook marked when it differs from the agent's current version (DEV-381: the changed dot)."""
    current = agent_store.current_version(db, agent) if agent.id else None
    saved = {book.get("playbook_uuid"): book for book in agent_store.normalized(current.snapshot).get("playbooks") or []} if current else {}
    fields = ("title", "used_when", "body", "always", "enabled")
    return [{**book, "changed": bool(current) and (book["playbook_uuid"] not in saved or any(saved[book["playbook_uuid"]].get(key) != book[key] for key in fields))} for book in books]


def _tier_uses(db: Session, agent: CoachAgent) -> dict[str, list[str]]:
    """What runs on each tier, in words, for the Model tab."""
    uses: dict[str, list[str]] = {tier: [] for tier in TIERS}
    snapshot = draft_runtime(db, agent)
    for key, trigger in TRIGGERS.items():
        uses[snapshot.tier_for(key)].append(trigger["label"])
    for tier, label in TIER_USES.items():
        uses[tier].append(label)
    return uses


def update_policy(db: Session, current_user: PublicUser, payload: CoachPolicyUpdate, agent: CoachAgent | None = None) -> dict:
    """Changes to an agent stay on its working copy until Save as version (CO-9 R7); turning Coach on or off is platform-wide."""
    policy = _policy(db)
    agent = agent_store.writable(db, agent)
    settings = dict(agent.settings or {})
    if payload.routines is not None:
        unknown = set(payload.routines) - set(TRIGGERS)
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown triggers: {', '.join(sorted(unknown))}.")
        settings["routines"] = {**(settings.get("routines") or {}), **{trigger: {"instructions": value.instructions.strip(), "tier": value.tier} for trigger, value in payload.routines.items()}}
    if payload.abilities is not None:
        unknown = set(payload.abilities) - ABILITY_KEYS
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown abilities: {', '.join(sorted(unknown))}.")
        settings["abilities"] = {**(settings.get("abilities") or {}), **payload.abilities}
    if payload.tool_instructions is not None:
        unknown = set(payload.tool_instructions) - ABILITY_KEYS
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown tools: {', '.join(sorted(unknown))}.")
        settings["tool_instructions"] = tool_instructions_of({"tool_instructions": {**(settings.get("tool_instructions") or {}), **payload.tool_instructions}})
    if payload.face_rules is not None:
        unknown = set(payload.face_rules) - set(emotes.FACE_RULES)
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown faces: {', '.join(sorted(unknown))}.")
        merged = {**(settings.get("face_rules") or {}), **payload.face_rules}
        # A rule worded as the default is no change.
        settings["face_rules"] = {face: text for face, text in face_rules_of({"face_rules": merged}).items() if text != emotes.FACE_RULES[face]}
    if payload.tiers is not None:
        keys = {key.key_uuid for key in list_keys(db)}
        tiers = dict(settings.get("tiers") or {})
        for tier, value in payload.tiers.items():
            if value.key_uuid and value.key_uuid not in keys:
                raise HTTPException(status_code=422, detail=f"The key chosen for {tier.capitalize()} no longer exists.")
            if value.key_uuid and not value.model.strip():
                raise HTTPException(status_code=422, detail=f"Choose a model for {tier.capitalize()}.")
            tiers[tier] = {"key_uuid": value.key_uuid, "model": value.model.strip(), "settings": value.settings.model_dump()}
        settings["tiers"] = tiers
    if payload.matching is not None:
        settings["matching"] = playbook_match.matching_settings(payload.matching.model_dump())
    if payload.enabled is not None:
        policy.enabled = payload.enabled
    agent_store.save_settings(db, agent, current_user.id, **{key: settings[key] for key in agent_store.SETTING_KEYS if key in settings})
    db.flush()
    if policy.enabled:
        # Learners get the live release, so that is what needs a Standard model.
        standard = (live_snapshot(db, policy)["tiers"] or {}).get("standard") or {}
        if not standard.get("key_uuid") or not standard.get("model"):
            then = " and save a version of the live agent" if policy.live_release_id else ""
            raise HTTPException(status_code=422, detail=f"Give the Standard tier a key and a model{then} before turning Coach on.")
    policy.updated_by_user_id = current_user.id
    policy.updated_at = datetime.utcnow()
    db.add(policy)
    db.commit()
    return policy_view(db, agent)


def save_playbook(db: Session, current_user: PublicUser, payload: CoachPlaybookWrite, playbook_uuid: str | None = None, agent: CoachAgent | None = None) -> dict:
    agent = agent_store.writable(db, agent)
    if playbook_uuid:
        book = agent_store.find_playbook(db, agent, playbook_uuid)
    else:
        book = CoachPlaybook(playbook_uuid=f"coach_playbook_{uuid4().hex}", title="", position=len(agent_store.playbooks_of(db, agent)), agent_id=agent.id)
    book.title, book.used_when, book.body = payload.title.strip(), " ".join(payload.used_when.split()), payload.body.strip()
    book.always, book.enabled = payload.always, payload.enabled
    book.updated_by_user_id, book.updated_at = current_user.id, datetime.utcnow()
    db.add(book)
    agent_store.save_settings(db, agent, current_user.id)
    db.commit()
    db.refresh(book)
    if not book.always and not book.moment and book.used_when:
        playbook_match.stored_vectors(db, [book.used_when])  # a changed Use when gets its embedding now (CO-11 R1)
    return _playbook_dict(book)


def delete_playbook(db: Session, playbook_uuid: str, agent: CoachAgent | None = None) -> None:
    agent = agent_store.writable(db, agent)
    db.delete(agent_store.find_playbook(db, agent, playbook_uuid))
    db.commit()


def reorder_playbooks(db: Session, payload: CoachOrder, agent: CoachAgent | None = None) -> list[dict]:
    rows = agent_store.playbooks_of(db, agent_store.writable(db, agent))
    by_uuid = {row.playbook_uuid: row for row in rows}
    ordered = [by_uuid[uuid] for uuid in payload.uuids if uuid in by_uuid]
    ordered += [row for row in rows if row not in ordered]
    for position, row in enumerate(ordered):
        row.position = position
        db.add(row)
    db.commit()
    return [_playbook_dict(row) for row in ordered]

