"""Coach agents (CO-9): the Agents tab, the agent page, New agent and Make live.

An agent is a whole Coach: model, playbooks, face and tools (abilities), with versions. Exactly one agent is live and
learners only ever talk to it. Every other agent is Testing once it has a saved version, or Draft before that.
Only platform admins reach any of this (routers/coach_admin.py depends on require_superadmin).
"""

from __future__ import annotations

from datetime import datetime

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.coach import TIERS, CoachAgent, CoachAgentCreate, CoachAvatarSet, CoachPolicy
from src.db.users import PublicUser
from src.services.coach import agent_store, releases
from src.services.coach import policy as coach_policy

# The sections of an agent page and the snapshot keys each one covers.
SECTIONS = {"model": ("tiers",), "playbooks": ("playbooks", "matching"), "face": ("face", "face_rules"), "tools": ("abilities", "tool_instructions")}


def status(agent: CoachAgent) -> str:
    return "live" if agent.live else "testing" if agent.current_version_id else "draft"


def _model_line(snapshot: dict) -> str:
    standard = (snapshot.get("tiers") or {}).get("standard") or {}
    return (standard.get("model") or "").strip() or "No model yet"


def _face_name(db: Session, set_uuid: str | None) -> str:
    if not set_uuid:
        return "Default face"
    row = db.exec(select(CoachAvatarSet).where(CoachAvatarSet.set_uuid == set_uuid)).first()
    return row.name if row else "Default face"


def changed_sections(current: dict | None, draft: dict) -> list[str]:
    """Sections whose unsaved changes differ from the current version (the Changed pill, CO-9 R5)."""
    if current is None:
        return list(SECTIONS)
    current, draft = agent_store.normalized(current), agent_store.normalized(draft)
    defaults = {"matching": coach_policy.playbook_match.matching_settings, "abilities": lambda saved: {key: bool((saved or {}).get(key, True)) for key in coach_policy.ABILITY_KEYS}}
    found = []
    for section, keys in SECTIONS.items():
        for key in keys:
            normal = defaults.get(key, lambda value: value or None)
            if normal(current.get(key)) != normal(draft.get(key)):
                found.append(section)
                break
    return found


def agent_card(db: Session, agent: CoachAgent) -> dict:
    """What an agent's card and header show (CO-9 R4, R5)."""
    draft = coach_policy.draft_snapshot(db, agent)
    current = agent_store.current_version(db, agent)
    books = [book for book in draft["playbooks"]]
    abilities = draft["abilities"]
    return {
        "agent_uuid": agent.agent_uuid, "name": agent.name, "status": status(agent), "live": agent.live, "copied_from": agent.copied_from,
        "model": _model_line(draft), "face": draft.get("face"), "face_name": _face_name(db, draft.get("face")),
        "playbook_count": len(books), "always_count": sum(1 for book in books if book["always"] and book["enabled"]),
        "off_count": sum(1 for book in books if not book["enabled"]),
        "tool_count": sum(1 for on in abilities.values() if on), "tool_total": len(abilities),
        "version": current.number if current else None,
        "changed": changed_sections(current.snapshot if current else None, draft),
        "updated_at": agent.updated_at,
    }


def list_agents(db: Session) -> dict:
    return {"agents": [agent_card(db, agent) for agent in agent_store.agents(db)]}


def agent_view(db: Session, agent_uuid: str) -> dict:
    """The agent page: header, section summaries, versions and tests (CO-9 R5)."""
    from src.services.coach import scenarios

    agent = agent_store.get_agent(db, agent_uuid)
    draft = coach_policy.draft_snapshot(db, agent)
    tiers = draft.get("tiers") or {}
    run = scenarios.latest_run(db, draft, finished=True)
    return {
        **agent_card(db, agent),
        "tiers_set": [tier for tier in TIERS if (tiers.get(tier) or {}).get("model")],
        "versions": releases.releases_view(db, agent),
        "tests": {"count": len(scenarios._tests(db)), "last_run": scenarios.run_dict(run)},
    }


def _unique_name(db: Session, name: str) -> str:
    taken = {agent.name.lower() for agent in agent_store.agents(db)}
    if name.lower() not in taken:
        return name
    number = 2
    while f"{name} {number}".lower() in taken:
        number += 1
    return f"{name} {number}"


def create_agent(db: Session, current_user: PublicUser, payload: CoachAgentCreate) -> dict:
    """New agent (CO-9 R6): a copy of an agent's unsaved working copy, or blank (the starting playbooks, no model)."""
    source = agent_store.get_agent(db, payload.copy_from) if payload.copy_from else None
    agent = CoachAgent(agent_uuid=agent_store.new_uuid("coach_agent"), name=_unique_name(db, payload.name.strip()), live=False,
                       copied_from=source.name if source else "", created_by_user_id=current_user.id, created_at=datetime.utcnow())
    db.add(agent)
    db.flush()
    if source is not None:
        snapshot = coach_policy.draft_snapshot(db, source)
    else:
        snapshot = {"abilities": {}, "tiers": {}, "routines": {trigger: {"instructions": text} for trigger, text in coach_policy.SEED_ROUTINES.items()},
                    "matching": None, "face": None,
                    "playbooks": [{"playbook_uuid": "", "title": title, "used_when": "Every conversation", "body": body, "always": True, "enabled": True}
                                  for title, body in coach_policy.SEED_PLAYBOOKS]}
    releases.restore(db, agent, snapshot, current_user.id, fresh_uuids=True)
    db.commit()
    db.refresh(agent)
    return agent_card(db, agent)


def rename_agent(db: Session, agent_uuid: str, name: str) -> dict:
    agent = agent_store.get_agent(db, agent_uuid)
    clean = name.strip()
    if clean.lower() != agent.name.lower():
        clean = _unique_name(db, clean)
    agent.name, agent.updated_at = clean, datetime.utcnow()
    db.add(agent)
    db.commit()
    return agent_card(db, agent)


def make_live(db: Session, current_user: PublicUser, agent_uuid: str) -> dict:
    """Make live (CO-9 R1, R7): learners get this agent's current version from now on. Unsaved changes stay unsaved."""
    agent = agent_store.get_agent(db, agent_uuid)
    if agent.live:
        raise HTTPException(status_code=422, detail=f"{agent.name} is already live.")
    version = agent_store.current_version(db, agent)
    if version is None:
        raise HTTPException(status_code=422, detail=f"Save a version of {agent.name} before making it live.")
    releases.check_runnable(db, version.snapshot)
    for other in db.exec(select(CoachAgent).where(CoachAgent.live == True)).all():  # noqa: E712
        other.live = False
        db.add(other)
    db.flush()
    agent.live, agent.updated_at = True, datetime.utcnow()
    db.add(agent)
    releases.point_learners_at(db, version)
    policy = db.get(CoachPolicy, coach_policy.POLICY_ID)
    if policy is not None:
        policy.updated_by_user_id, policy.updated_at = current_user.id, datetime.utcnow()
    db.commit()
    return agent_card(db, agent)


def delete_agent(db: Session, agent_uuid: str) -> None:
    agent = agent_store.get_agent(db, agent_uuid)
    if agent.live:
        raise HTTPException(status_code=422, detail="The live agent can't be deleted. Make another agent live first.")
    db.delete(agent)
    db.commit()
