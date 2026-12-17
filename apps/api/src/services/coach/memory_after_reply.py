"""Coach memory extraction runs after the reply is sent (C-10, DEV-377).

Extraction is a second model call. It used to run before /hub/advisor answered, so every reply
waited for it. Now the reply goes out first and the extraction runs as a background task on its
own database session. The learner's message still gets its saved memories: the chat asks for them
with GET /hub/messages/{uuid}/memory-changes until they are ready.

What changed is kept for ten minutes in Redis, with an Undo's previous words (CH-43), shown once.
Without Redis the receipts in the database still say what was saved, without the Undo text.
"""

from __future__ import annotations

import json
import logging
import os

from fastapi import BackgroundTasks, Request
from fastapi.encoders import jsonable_encoder
from sqlmodel import Session

from src.services.hub_memory import _message, active_memory_summaries, apply_memory_candidates, memory_settings, message_memory_receipts

logger = logging.getLogger(__name__)

KEEP_SECONDS = 600
PENDING = "pending"


def _redis():
    import redis

    url = os.environ.get("LAUNCHLMS_REDIS_CONNECTION_STRING") or ""
    if not url:
        try:
            from config.config import get_launchlms_config

            url = get_launchlms_config().redis_config.redis_connection_string or ""
        except Exception:  # noqa: BLE001
            url = ""
    return redis.Redis.from_url(url, socket_connect_timeout=2, socket_timeout=2) if url else None


def _key(message_uuid: str) -> str:
    return f"hub:memory_changes:{message_uuid}"


def _store(message_uuid: str, user_id: int, value) -> None:
    try:
        client = _redis()
        if client is not None:
            client.set(_key(message_uuid), json.dumps(jsonable_encoder({"user_id": int(user_id), "value": value})), ex=KEEP_SECONDS)
    except Exception:  # noqa: BLE001  Redis is a convenience here, never a reason to fail
        logger.warning("hub_memory_changes_cache_unavailable", exc_info=True)


def _load(message_uuid: str, user_id: int):
    try:
        client = _redis()
        raw = client.get(_key(message_uuid)) if client is not None else None
    except Exception:  # noqa: BLE001
        return None
    if not raw:
        return None
    data = json.loads(raw)
    return data.get("value") if int(data.get("user_id") or 0) == int(user_id) else None


def _session_like(request: Request) -> Session:
    """A new session in the same world as the request: a demo visitor's own copy, or the live site."""
    from src.core.events import database

    namespace = getattr(request.state, "demo_namespace", None)
    if namespace:
        from src.services.demo.namespaces import visitor_session

        return visitor_session(database.engine, namespace, request.state.demo_session_id)
    return database._bound_request_transactions(Session(database.engine))


async def extract_and_save(request: Request, *, org_id: int, user_id: int, user_content: str, message_uuid: str,
                           summaries: list, safety_identifier: str) -> list[dict]:
    """The background half: one extraction call, then the changes it asks for."""
    from src.services.hub_advisor import AdvisorError, extract_hub_memory_candidates

    changes: list[dict] = []
    with _session_like(request) as db_session:
        try:
            candidates, model = await extract_hub_memory_candidates(user_content, summaries, safety_identifier, db_session=db_session)
        except AdvisorError:
            logger.warning("hub_memory_extraction_failed org_id=%s user_id=%s", org_id, user_id)
        except Exception:  # noqa: BLE001  after the reply, nothing is left to fail but the memory itself
            logger.exception("hub_memory_extraction_crashed org_id=%s user_id=%s", org_id, user_id)
        else:
            changes = apply_memory_candidates(db_session, org_id=org_id, user_id=user_id, message_uuid=message_uuid,
                                              candidates=candidates, extraction_model=model)
    _store(message_uuid, user_id, changes)
    return changes


def schedule(request: Request, tasks: BackgroundTasks, db_session: Session, *, org_id: int, user_id: int,
             user_content: str, message_uuid: str) -> bool:
    """Queue the extraction to run once the reply is sent; True when one was queued (memory is on)."""
    from src.services.hub_advisor import advisor_safety_identifier

    if not memory_settings(db_session, org_id, user_id)["enabled"]:
        return False
    summaries = active_memory_summaries(db_session, org_id, user_id)  # read now: the request's session closes first
    _store(message_uuid, user_id, PENDING)
    tasks.add_task(extract_and_save, request, org_id=org_id, user_id=user_id, user_content=user_content,
                   message_uuid=message_uuid, summaries=summaries, safety_identifier=advisor_safety_identifier(user_id))
    return True


def changes_for(db_session: Session, org_id: int, user_id: int, message_uuid: str) -> dict:
    """What memory changed from this learner message: ``pending`` until the extraction has run."""
    message = _message(db_session, message_uuid, org_id, user_id)  # 404 unless it is this learner's own
    if message.role != "user" or message.id is None:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="Conversation message not found")
    kept = _load(message_uuid, user_id)
    if kept == PENDING:
        return {"pending": True, "memory_changes": []}
    if isinstance(kept, list):
        return {"pending": False, "memory_changes": kept}
    return {"pending": False, "memory_changes": message_memory_receipts(db_session, [int(message.id)]).get(int(message.id), [])}
