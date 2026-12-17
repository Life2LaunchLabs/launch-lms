"""A Coach turn streamed as newline-delimited JSON (CO-12 DEV-375, coach activities DEV-380).

Events, in order: ``status`` lines saying what Coach is doing, ``line`` when an activity turn starts a line of
its own, ``face``, ``text`` (replaces the words shown) and ``delta`` (adds to them) as the words are written,
then one ``final`` carrying exactly what the plain route returns, or one ``error`` with the status and detail
that route would have answered with.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable

from fastapi import HTTPException
from fastapi.responses import StreamingResponse

from src.services.coach import reply_stream

logger = logging.getLogger(__name__)


def _line(event: dict) -> str:
    return json.dumps(event, default=str, ensure_ascii=False) + "\n"


def streamed_turn(run: Callable[[], Awaitable[dict]], first_status: str | None = None) -> StreamingResponse:
    """A turn as NDJSON: what the turn emits while it runs, then ``final`` with what ``run`` returns (the plain
    route's answer) or ``error`` with the status and detail the plain route would have answered with. Also used
    by the coach activity routes (DEV-380)."""
    queue: asyncio.Queue[dict | None] = asyncio.Queue()

    async def turn() -> None:
        reply_stream.attach(queue.put_nowait)  # this task's own context: only this turn's requests stream
        try:
            queue.put_nowait({"type": "final", "reply": await run()})
        except HTTPException as error:
            queue.put_nowait({"type": "error", "status": error.status_code, "detail": error.detail})
        except Exception:
            logger.exception("Coach reply stream failed")
            queue.put_nowait({"type": "error", "status": 500, "detail": "The advisor is temporarily unavailable."})
        finally:
            queue.put_nowait(None)

    if first_status:
        queue.put_nowait({"type": "status", "text": first_status})
    task = asyncio.create_task(turn())

    async def lines():
        while (event := await queue.get()) is not None:
            yield _line(event)
        await task  # the turn has finished, so its background work (memory after the reply) runs after the stream

    # Each line goes out as it's written: X-Accel-Buffering for Nginx, and an encoding already set so the
    # app's GZip middleware passes the stream through instead of holding it back to compress.
    headers = {"Cache-Control": "no-store", "X-Accel-Buffering": "no", "Content-Encoding": "identity"}
    return StreamingResponse(lines(), media_type="application/x-ndjson", headers=headers)
