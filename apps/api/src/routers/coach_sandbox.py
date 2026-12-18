"""The Coach sandbox (CO-10, DEV-373). Served under /demo so it works inside a demo session.

Every call but ``start`` comes from inside a sandbox session and is checked by ``sandbox.current``:
an active sandbox, opened by a platform admin who still is one (R12). Agent settings go through the
same Coach admin endpoints as Platform › Coach, as that admin (``/sandbox/coach/...``).
"""

from contextvars import ContextVar
from datetime import timedelta
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlmodel import Session

from src.db.users import PublicUser
from src.security.auth import create_access_token, create_refresh_token, get_current_user
from src.security.superadmin import _get_current_user_lazy
from src.services.coach import agents, releases, sandbox, sandbox_views
from src.routers.demo import control_db
from src.services.goals.coach_context import GoalSurfaceHint

router = APIRouter()


class Scenario(BaseModel):
    surface: GoalSurfaceHint | None = None


class Visit(BaseModel):
    path: str = Field(min_length=1, max_length=300, pattern=r"^/")
    title: str = Field(default="", max_length=200)


class Finish(BaseModel):
    # agent_uuid -> "save" or "discard" (R11)
    choices: dict[str, str] = Field(default_factory=dict, max_length=50)
    notes: dict[str, str] = Field(default_factory=dict, max_length=50)


@router.post("/sandbox/start", status_code=202)
def start_sandbox(request: Request, body: sandbox.SandboxStart, db: Session = Depends(control_db)):
    from src.routers.demo import pending_id, pending_ticket
    from src.services.demo.access import claims

    replacing = tuple(identifier for identifier in (claims(request).get("demo_session"), pending_id(request)) if identifier)
    return pending_ticket(sandbox.start(db, request, body, replacing))


def _view(db: Session, box: sandbox.Sandbox) -> dict:
    from src.services.demo import cast
    from src.services.demo.cohort import default_org

    member = cast.cast(db, knows=False)
    return {
        "agent": agents.agent_card(db, box.agent),
        "agents": agents.list_agents(db)["agents"],
        "learner_user_id": box.session.pilot_user_id,
        "cast": member,
        "operator": {"first_name": box.operator.first_name, "last_name": box.operator.last_name},
        "main_org_slug": default_org(db).slug,
        "expires_at": box.session.expires_at.isoformat() + "Z",
    }


@router.get("/sandbox")
def get_sandbox(request: Request, db: Session = Depends(control_db)):
    return _view(db, sandbox.current(request, db))


@router.post("/sandbox/agent")
def switch_sandbox_agent(request: Request, body: sandbox.SandboxAgent, db: Session = Depends(control_db)):
    box = sandbox.current(request, db)
    box.agent = sandbox.switch_agent(db, box, body.agent)
    return _view(db, box)


@router.post("/sandbox/scenario")
def sandbox_scenario(request: Request, body: Scenario, db: Session = Depends(control_db)):
    return sandbox_views.scenario(sandbox.current(request, db).session, body.surface)


@router.post("/sandbox/places/{action}")
def sandbox_place(request: Request, action: Literal["welcome", "start_goal"], db: Session = Depends(control_db)):
    """DEV-381: the Context picker's Welcome (played again) and Start a goal, in the sandbox's copy of the learner."""
    return sandbox_views.open_place(sandbox.current(request, db).session, action)


@router.get("/sandbox/log")
def sandbox_log(request: Request, db: Session = Depends(control_db)):
    return sandbox_views.log(sandbox.current(request, db).session)


@router.get("/sandbox/session")
def sandbox_session(request: Request, db: Session = Depends(control_db)):
    return sandbox_views.summary(sandbox.current(request, db).session)


@router.post("/sandbox/pages")
def sandbox_page(request: Request, body: Visit, db: Session = Depends(control_db)):
    sandbox_views.note_page(sandbox.current(request, db).session, body.path, body.title)
    return {"ok": True}


def _unsaved(db: Session) -> list[dict]:
    return [card for card in agents.list_agents(db)["agents"] if card.get("changed")]


@router.get("/sandbox/done")
def sandbox_unsaved(request: Request, db: Session = Depends(control_db)):
    sandbox.current(request, db)
    return {"agents": _unsaved(db)}


@router.post("/admin/sandbox/done")
def finish_sandbox(request: Request, body: Finish, db: Session = Depends(control_db)):
    """R11: save or discard each agent's unsaved changes, end the sandbox and sign the admin back in."""
    from src.services.coach import agent_store
    from src.services.demo.lifecycle import end

    box = sandbox.current(request, db)
    operator = PublicUser(**box.operator.model_dump())
    for agent_uuid, choice in body.choices.items():
        agent = agent_store.get_agent(db, agent_uuid)
        if choice == "save":
            releases.release(db, operator, (body.notes.get(agent_uuid) or "Saved from the Coach sandbox")[:2000], agent)
        elif choice == "discard" and agent_store.current_version(db, agent):
            releases.discard_draft(db, operator, agent)
    end(db, box.session.id)
    return {
        "tokens": {
            "access_token": create_access_token({"sub": box.operator.email}),
            "refresh_token": create_refresh_token({"sub": box.operator.email}, timedelta(days=30)),
        },
        "agent": box.agent.agent_uuid,
    }


# The Coach admin endpoints, as the sandbox's platform admin ---------------------------------------

_operator: ContextVar[PublicUser | None] = ContextVar("coach_sandbox_operator", default=None)


def _as_operator() -> PublicUser:
    user = _operator.get()
    if user is None:
        raise HTTPException(403, "Only platform admins can use the Coach sandbox.")
    return user


def _coach_app() -> FastAPI:
    from src.routers import coach_admin

    app = FastAPI()
    app.include_router(coach_admin.router, prefix="/coach")
    app.dependency_overrides[_get_current_user_lazy] = _as_operator
    app.dependency_overrides[get_current_user] = _as_operator
    return app


_COACH_APP: FastAPI | None = None


@router.api_route("/sandbox/coach", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
@router.api_route("/sandbox/coach/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
async def sandbox_coach(request: Request, path: str = "", db: Session = Depends(control_db)):
    """Agent settings in the sandbox's sidebar (R6), through Platform › Coach's own endpoints."""
    global _COACH_APP
    operator = PublicUser(**sandbox.current(request, db).operator.model_dump())
    if _COACH_APP is None:
        _COACH_APP = _coach_app()
    token = _operator.set(operator)
    try:
        headers = {key: value for key, value in request.headers.items() if key.lower() in ("content-type",)}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=_COACH_APP), base_url="http://coach-sandbox") as client:
            answer = await client.request(request.method, "/coach" + ("/" + path.strip("/") if path.strip("/") else ""), params=dict(request.query_params), content=await request.body(), headers=headers)
    finally:
        _operator.reset(token)
    return Response(answer.content, status_code=answer.status_code, media_type=answer.headers.get("content-type"))
