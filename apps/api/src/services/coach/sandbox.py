"""The Coach sandbox (CO-10, DEV-373): a platform admin tries an agent as a demo learner in the real app.

A sandbox is a demo session (services/demo) whose tag names the agent being tried and the platform
admin who opened it: ``sandbox:<agent_uuid>:<admin user id>``. The session is a private copy of a cast
member (services/demo/cast), so nothing the admin does touches a real learner (R1, R12). Coach in that
session runs on the agent's working copy, unsaved changes included (``runtime_agent``), and switching
agent rewrites the tag so the next message goes to the new one (R9).

Every sandbox call checks the session again: it must be active and a sandbox, and the admin named in
the tag must still be a platform admin and be the one whose credential carries it (``current``).
"""

from dataclasses import dataclass

from fastapi import HTTPException, Request
from pydantic import BaseModel, Field
from sqlmodel import Session

from src.db.coach import CoachAgent
from src.db.demo import DemoSession
from src.db.users import User

PREFIX = "sandbox:"


class SandboxStart(BaseModel):
    agent: str = Field(min_length=1, max_length=80)
    learner: str = Field(default="", max_length=40)


class SandboxAgent(BaseModel):
    agent: str = Field(min_length=1, max_length=80)


def tag_for(agent_uuid: str, operator_id: int) -> str:
    return f"{PREFIX}{agent_uuid}:{int(operator_id)}"


def parse(tag: str | None) -> tuple[str, int] | None:
    if not tag or not tag.startswith(PREFIX):
        return None
    agent_uuid, _, operator = tag[len(PREFIX):].rpartition(":")
    return (agent_uuid, int(operator)) if agent_uuid and operator.isdigit() else None


def is_sandbox_tag(tag: str | None) -> bool:
    return parse(tag) is not None


def operator_of(tag: str | None) -> int | None:
    parsed = parse(tag)
    return parsed[1] if parsed else None


@dataclass
class Sandbox:
    session: DemoSession
    agent: CoachAgent
    operator: User


def _agent(db: Session, agent_uuid: str) -> CoachAgent:
    from src.services.coach import agent_store

    try:
        return agent_store.get_agent(db, agent_uuid)
    except HTTPException:
        # The agent was deleted while the sandbox was open: carry on with the live one.
        return agent_store.live_agent(db, create=True)


def _platform_admin(db: Session, user_id: int | None) -> User:
    from src.security.superadmin import is_user_superadmin

    user = db.get(User, int(user_id)) if user_id else None
    if not user or not is_user_superadmin(user.id, db):
        raise HTTPException(403, "Only platform admins can use the Coach sandbox.")
    return user


def current(request: Request, db: Session) -> Sandbox:
    """The sandbox this request comes from, checked again on every call (R12)."""
    from src.services.demo.access import claims
    from src.services.demo.lifecycle import active_session

    payload = claims(request)
    if not payload.get("demo_session"):
        raise HTTPException(403, "Open the Coach sandbox from an agent first.")
    session = active_session(db, payload["demo_session"])
    parsed = parse(session.tag)
    if not parsed or payload.get("demo_operator") != parsed[1]:
        raise HTTPException(403, "This demo session is not a Coach sandbox.")
    operator = _platform_admin(db, parsed[1])
    return Sandbox(session, _agent(db, parsed[0]), operator)


def opener(request: Request, db: Session) -> User:
    """Who is opening a sandbox: a signed-in platform admin, or the admin of the sandbox they're in."""
    from src.services.demo.access import claims
    from sqlmodel import select

    payload = claims(request)
    if payload.get("demo_session"):
        return current(request, db).operator
    user = db.exec(select(User).where(User.email == payload.get("sub"))).first() if payload.get("sub") else None
    return _platform_admin(db, user.id if user else None)


def start(db: Session, request: Request, body: SandboxStart, replacing: tuple[str, ...] = ()) -> DemoSession:
    """R1: a live demo session of a cast member with that agent, with no setup steps."""
    from src.services.coach import agent_store
    from src.services.demo import cast
    from src.services.demo.lifecycle import admit

    admin = opener(request, db)
    agent = agent_store.get_agent(db, body.agent)
    people = cast.cast(db, knows=False)
    handle = body.learner or next((person["handle"] for person in people if not person["new_learner"]), "")
    if not handle:
        raise HTTPException(422, "Add a demo learner to the cast first (Platform › Demo).")
    member, user = cast.find(db, handle)
    try:
        return admit(db, f"sandbox-{admin.id}", user.id, replacing, tag_for(agent.agent_uuid, int(admin.id)), pickable=False)
    except HTTPException as error:
        if error.status_code == 422:
            raise HTTPException(422, f"{user.first_name or member.handle} isn't in the published demo yet. Publish the demo (Platform › Demo), then try again.") from None
        raise


def switch_agent(db: Session, sandbox: Sandbox, agent_uuid: str) -> CoachAgent:
    """R9: the next message goes to the newly picked agent."""
    from src.services.coach import agent_store

    agent = agent_store.get_agent(db, agent_uuid)
    row = db.get(DemoSession, sandbox.session.id)
    if row is None:
        raise HTTPException(404, "The sandbox ended.")
    row.tag = tag_for(agent.agent_uuid, int(sandbox.operator.id))
    db.add(row)
    db.commit()
    return agent


def runtime_agent(db: Session) -> CoachAgent | None:
    """The agent Coach runs as in this request's sandbox; None outside a sandbox. ``db`` is the control database."""
    from src.services.demo.context import current_demo

    context = current_demo.get()
    if not context:
        return None
    session = db.get(DemoSession, context.session_id)
    parsed = parse(session.tag if session else None)
    return _agent(db, parsed[0]) if parsed else None
