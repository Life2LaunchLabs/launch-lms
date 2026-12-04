"""The record of facts a learner had Coach forget (C-4), so a forgotten fact stays forgotten (CH-40).

A record keeps no words: only a one-way key of the fact's terms and when it was deleted. Coach may learn the
fact again only from a message the learner writes after the delete, that is, only if they tell Coach again.
"""

from datetime import datetime
from hashlib import sha256

from sqlmodel import Session, select

from src.db.hub import HubMemory, HubMemoryDeletion

DELETED_FROM = {"learner", "chat", "clear"}


def deletion_key(normalized_key: str) -> str:
    """One key for a fact however its terms are ordered, so a reworded copy of it still matches."""
    terms = " ".join(sorted(set(normalized_key.split())))
    return sha256(terms.encode("utf-8")).hexdigest()


def record_deletions(db_session: Session, memories: list[HubMemory], deleted_from: str) -> None:
    """Record that the learner deleted these facts. Callers commit, in the same commit as the delete."""
    if deleted_from not in DELETED_FROM:
        raise ValueError(f"unknown deletion source: {deleted_from}")
    now = datetime.utcnow()
    for memory in memories:
        if not memory.normalized_key.strip():
            continue
        db_session.add(HubMemoryDeletion(
            org_id=memory.org_id, user_id=memory.user_id, key_hash=deletion_key(memory.normalized_key),
            deleted_from=deleted_from, deleted_at=now,
        ))


def forgotten_since(
    db_session: Session, org_id: int, user_id: int, normalized_key: str, written_at: datetime,
) -> bool:
    """Whether this learner deleted this fact after a message written at ``written_at``.

    A message from before the delete may never teach the fact again; one written after it can.
    """
    if not normalized_key.strip():
        return False
    return db_session.exec(select(HubMemoryDeletion.id).where(
        HubMemoryDeletion.org_id == org_id,
        HubMemoryDeletion.user_id == user_id,
        HubMemoryDeletion.key_hash == deletion_key(normalized_key),
        HubMemoryDeletion.deleted_at >= written_at,
    )).first() is not None
