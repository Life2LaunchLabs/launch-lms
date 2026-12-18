"""Where a Coach agent's working copy lives (CO-9), shared by policy.py, releases.py and agents.py.

Every admin call names an agent by its uuid, or none for the live agent. The live agent is the one learners talk to;
its current version is mirrored in ``coach_policy.live_release_id`` so everything that reads Coach at run time keeps
one pointer to follow.
"""

from __future__ import annotations

from datetime import datetime
from uuid import uuid4

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.coach import CoachAgent, CoachPlaybook, CoachRelease

POLICY_ID = 1
SETTING_KEYS = ("abilities", "tiers", "routines", "matching", "face", "tool_instructions", "face_rules")
# Chat jobs that were routines become playbooks on the agent (CO-9 R8); each is added exactly when its moment runs.
CHAT_MOMENTS = {"learner_message": "Every chat reply", "planning_session": "Planning a goal with the learner"}


def new_uuid(prefix: str) -> str:
    return f"{prefix}_{uuid4().hex}"


def live_agent(db: Session, create: bool = False) -> CoachAgent:
    """The agent learners talk to. Before any exists (a new platform), reading gets an unsaved stand-in that holds the
    playbooks from before agents; ``create`` makes the real one and gives it those playbooks and versions."""
    agent = db.exec(select(CoachAgent).where(CoachAgent.live == True)).first()  # noqa: E712
    if agent is None and not create:
        return CoachAgent(agent_uuid="", name="Coach", live=True)
    if agent is None:
        agent = CoachAgent(agent_uuid=new_uuid("coach_agent"), name="Coach", live=True)
        db.add(agent)
        db.commit()
        db.refresh(agent)
        _adopt_loose_rows(db, agent)
    return agent


def _adopt_loose_rows(db: Session, agent: CoachAgent) -> None:
    """Playbooks and versions from before agents (no agent yet) belong to the first live agent."""
    for row in db.exec(select(CoachPlaybook).where(CoachPlaybook.agent_id == None)).all():  # noqa: E711
        row.agent_id = agent.id
        db.add(row)
    for row in db.exec(select(CoachRelease).where(CoachRelease.agent_id == None)).all():  # noqa: E711
        row.agent_id = agent.id
        db.add(row)
    db.commit()


def get_agent(db: Session, agent_uuid: str) -> CoachAgent:
    agent = db.exec(select(CoachAgent).where(CoachAgent.agent_uuid == agent_uuid)).first()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found.")
    return agent


def agent_for(db: Session, agent_uuid: str | None = None) -> CoachAgent:
    """The agent an admin call names, or the live agent when it names none (made if needed: admin calls write)."""
    return get_agent(db, agent_uuid) if agent_uuid else live_agent(db, create=True)


def agents(db: Session) -> list[CoachAgent]:
    return list(db.exec(select(CoachAgent).order_by(CoachAgent.live.desc(), CoachAgent.created_at, CoachAgent.id)).all())  # type: ignore[attr-defined]


def playbooks_of(db: Session, agent: CoachAgent) -> list[CoachPlaybook]:
    return list(db.exec(select(CoachPlaybook).where(CoachPlaybook.agent_id == agent.id).order_by(CoachPlaybook.position, CoachPlaybook.id)).all())


def find_playbook(db: Session, agent: CoachAgent, playbook_uuid: str) -> CoachPlaybook:
    """One of this agent's playbooks; another agent's playbook is not found here."""
    row = db.exec(select(CoachPlaybook).where(CoachPlaybook.playbook_uuid == playbook_uuid, CoachPlaybook.agent_id == agent.id)).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Playbook not found.")
    return row


def versions_of(db: Session, agent: CoachAgent) -> list[CoachRelease]:
    return list(db.exec(select(CoachRelease).where(CoachRelease.agent_id == agent.id).order_by(CoachRelease.number.desc())).all())  # type: ignore[attr-defined]


def writable(db: Session, agent: CoachAgent | None) -> CoachAgent:
    """An agent to save to: the one given, or the live agent, made if the platform has none yet."""
    return agent if agent is not None and agent.id is not None else live_agent(db, create=True)


def current_version(db: Session, agent: CoachAgent) -> CoachRelease | None:
    return db.get(CoachRelease, agent.current_version_id) if agent.current_version_id else None


def save_settings(db: Session, agent: CoachAgent, user_id: int | None, **values) -> None:
    agent.settings = {**(agent.settings or {}), **values}
    agent.updated_at = datetime.utcnow()
    db.add(agent)


def moment_playbooks(routines: dict) -> list[dict]:
    """The chat routines of a snapshot from before agents, as the playbooks they became (CO-9 R8)."""
    books = []
    for moment, title in CHAT_MOMENTS.items():
        text = ((routines or {}).get(moment) or {}).get("instructions", "").strip()
        if text:
            books.append({"playbook_uuid": f"coach_playbook_moment_{moment}", "title": title, "used_when": "", "body": text,
                          "always": False, "enabled": True, "moment": moment})
    return books


def normalized(snapshot: dict) -> dict:
    """A snapshot in today's shape: chat routines moved into moment playbooks, so an old version runs and compares the same."""
    routines = dict(snapshot.get("routines") or {})
    moved = [book for book in moment_playbooks(routines) if book["playbook_uuid"] not in {item.get("playbook_uuid") for item in snapshot.get("playbooks") or []}]
    for moment in CHAT_MOMENTS:
        if moment in routines:
            routines[moment] = {**routines[moment], "instructions": ""}
    playbooks = [{**book, "moment": book.get("moment")} for book in snapshot.get("playbooks") or []] + moved
    return {**snapshot, "routines": routines, "playbooks": playbooks}
