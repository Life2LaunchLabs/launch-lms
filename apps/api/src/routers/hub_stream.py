"""Coach's reply as it's written (CO-12, DEV-375): the chat turn of POST /hub/advisor, streamed.

The response is newline-delimited JSON. Events, in order: ``status`` lines saying what Coach is doing (R2),
``face`` when the reply's face tag arrives, ``text`` (replaces the words shown) and ``delta`` (adds to them)
as the words are written (R1, R3), then one ``final`` event carrying exactly what POST /hub/advisor returns
(R5), or one ``error`` event with the status and detail that route would have answered with.
"""

from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, Request
from fastapi.encoders import jsonable_encoder
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.users import PublicUser
from src.routers.hub import HubAdvisorRequest, HubAdvisorResponse, create_hub_advice
from src.security.auth import get_current_user
from src.services.coach import reply_stream
from src.services.coach.turn_stream import streamed_turn

router = APIRouter()


@router.post("/advisor/stream")
async def stream_hub_advice(
    request: Request,
    org_id: int,
    body: HubAdvisorRequest,
    background_tasks: BackgroundTasks,
    current_user: PublicUser = Depends(get_current_user),
    db_session: Session = Depends(get_db_session),
):
    async def reply() -> dict:
        answer = await create_hub_advice(request, org_id, body, background_tasks, current_user, db_session)
        return jsonable_encoder(answer if isinstance(answer, HubAdvisorResponse) else HubAdvisorResponse.model_validate(answer))

    surface = body.surface.surface if body.surface else None
    return streamed_turn(reply, reply_stream.SURFACE_STATUS.get(surface or "", "Thinking…"))
