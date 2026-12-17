"""Coach's reply as it's written (CO-12, DEV-375): the chat turn of POST /hub/advisor, streamed.

The response is newline-delimited JSON. Events, in order: ``status`` lines saying what Coach is doing (R2),
``face`` when the reply's face tag arrives, ``text`` (replaces the words shown) and ``delta`` (adds to them)
as the words are written (R1, R3), then one ``final`` event carrying exactly what POST /hub/advisor returns
(R5), or one ``error`` event with the status and detail that route would have answered with.
"""

from __future__ import annotations

import asyncio
import json
import logging

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.users import PublicUser
from src.routers.hub import HubAdvisorRequest, HubAdvisorResponse, create_hub_advice
from src.security.auth import get_current_user
from src.services.coach import reply_stream

logger = logging.getLogger(__name__)
router = APIRouter()


def _line(event: dict) -> str:
    return json.dumps(event, default=str, ensure_ascii=False) + "\n"


@router.post("/advisor/stream")
async def stream_hub_advice(
    request: Request,
    org_id: int,
    body: HubAdvisorRequest,
    background_tasks: BackgroundTasks,
    current_user: PublicUser = Depends(get_current_user),
    db_session: Session = Depends(get_db_session),
):
    queue: asyncio.Queue[dict | None] = asyncio.Queue()

    async def turn() -> None:
        reply_stream.attach(queue.put_nowait)  # this task's own context: only this turn's requests stream
        try:
            reply = await create_hub_advice(request, org_id, body, background_tasks, current_user, db_session)
            reply = reply if isinstance(reply, HubAdvisorResponse) else HubAdvisorResponse.model_validate(reply)
            queue.put_nowait({"type": "final", "reply": jsonable_encoder(reply)})
        except HTTPException as error:
            queue.put_nowait({"type": "error", "status": error.status_code, "detail": error.detail})
        except Exception:
            logger.exception("Coach reply stream failed")
            queue.put_nowait({"type": "error", "status": 500, "detail": "The advisor is temporarily unavailable."})
        finally:
            queue.put_nowait(None)

    surface = body.surface.surface if body.surface else None
    queue.put_nowait({"type": "status", "text": reply_stream.SURFACE_STATUS.get(surface or "", "Thinking…")})
    task = asyncio.create_task(turn())

    async def lines():
        while (event := await queue.get()) is not None:
            yield _line(event)
        await task  # the turn has finished, so its background work (memory after the reply) runs after the stream

    # Each line goes out as it's written: X-Accel-Buffering for Nginx, and an encoding already set so the
    # app's GZip middleware passes the stream through instead of holding it back to compress.
    headers = {"Cache-Control": "no-store", "X-Accel-Buffering": "no", "Content-Encoding": "identity"}
    return StreamingResponse(lines(), media_type="application/x-ndjson", headers=headers)
