"""Playbook matching by meaning (CO-11, DEV-374).

Each playbook has a one-line "Use when". Its embedding is stored by the text's hash in
``coach_embedding``, so it is made once per wording and refreshed whenever the wording changes,
whichever draft or release the wording comes from. On each reply Coach gets every always-on playbook
that is On, then the other On playbooks whose Use when is at least Min similarity to the learner's
newest message, most similar first, until the next one would pass Max characters. An Off playbook
never reaches Coach. What went in, with the scores, is the reply's trace (``current_trace``), which
record_advice saves on Coach's message for the sandbox to read.

Embeddings come from the platform's embedding service (the same one resource search uses). Under
TESTING or the local UI fixtures a deterministic word-hash embedder stands in, so matching works
without the service; it only knows shared words, not meaning.
"""

from __future__ import annotations

import hashlib
import logging
import math
import os
import re
import time
from contextvars import ContextVar
from datetime import datetime
from functools import lru_cache

import httpx
from sqlmodel import Session, select

from src.db.coach import CoachEmbedding

logger = logging.getLogger(__name__)

DEFAULT_MIN_SIMILARITY = 0.55
DEFAULT_MAX_CHARS = 12_000
SEARCH_RESULTS = 3
DIMENSIONS = 384
FIXTURE_MODEL = "word-hash-384"

# What Coach was given on this reply: {"playbooks": [...], "searches": [...]}. Set while the reply is built.
current_trace: ContextVar[dict | None] = ContextVar("coach_playbook_trace", default=None)


def matching_settings(saved: dict | None) -> dict:
    saved = saved or {}
    try:
        minimum = float(saved.get("min_similarity", DEFAULT_MIN_SIMILARITY))
    except (TypeError, ValueError):
        minimum = DEFAULT_MIN_SIMILARITY
    try:
        max_chars = int(saved.get("max_chars", DEFAULT_MAX_CHARS))
    except (TypeError, ValueError):
        max_chars = DEFAULT_MAX_CHARS
    return {"min_similarity": min(max(minimum, 0.0), 1.0), "max_chars": min(max(max_chars, 500), 60_000)}


def _fixture() -> bool:
    return os.getenv("TESTING", "").lower() == "true" or os.getenv("LAUNCHLMS_UI_TEST_FIXTURES", "").lower() == "true"


def model_name() -> str:
    if _fixture():
        return FIXTURE_MODEL
    from src.services.search.resource_search import embedding_model

    return embedding_model()


_WORDS = re.compile(r"[a-z0-9]+")


def _word_hash_vector(text: str) -> list[float]:
    vector = [0.0] * DIMENSIONS
    for word in _WORDS.findall(text.casefold()):
        stem = word[:5]  # crude stemming, so "careers" and "career" meet
        index = int(hashlib.sha256(stem.encode()).hexdigest(), 16) % DIMENSIONS
        vector[index] += 1.0
    return _normalized(vector)


def _normalized(vector: list[float]) -> list[float]:
    length = math.sqrt(sum(value * value for value in vector))
    return [value / length for value in vector] if length else vector


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Vectors for the texts, in order. Raises on a service failure."""
    if not texts:
        return []
    if _fixture():
        return [_word_hash_vector(text) for text in texts]
    from src.services.search.resource_search import EMBEDDING_DIMENSIONS, embedding_url

    with httpx.Client(timeout=5) as client:
        response = client.post(embedding_url(), json={"input": texts, "model": model_name(), "truncate": True})
    response.raise_for_status()
    vectors = response.json().get("embeddings", [])
    if len(vectors) != len(texts) or any(len(vector) != EMBEDDING_DIMENSIONS for vector in vectors):
        raise RuntimeError("The embedding service returned an incomplete batch.")
    return [_normalized([float(value) for value in vector]) for vector in vectors]


@lru_cache(maxsize=512)
def _query_vector(text: str, model: str) -> tuple[float, ...]:
    return tuple(embed_texts([text])[0])


def query_vector(text: str) -> list[float] | None:
    """The learner message's vector, or None when the service can't be reached (then only always-on playbooks go in)."""
    if not text.strip():
        return None
    try:
        return list(_query_vector(text.strip()[:2000], model_name()))
    except Exception:  # noqa: BLE001
        logger.warning("coach_playbook_query_embedding_failed", exc_info=True)
        return None


def text_hash(text: str) -> str:
    return hashlib.sha256(" ".join(text.split()).casefold().encode()).hexdigest()


def stored_vectors(db: Session, texts: list[str], make_missing: bool = True) -> dict[str, list[float]]:
    """{text: vector} for each Use when line, making and saving the ones not stored yet (when the service answers)."""
    model = model_name()
    wanted = {text_hash(text): text for text in texts if text.strip()}
    if not wanted:
        return {}
    rows = db.exec(select(CoachEmbedding).where(CoachEmbedding.text_hash.in_(list(wanted)), CoachEmbedding.model == model)).all()  # type: ignore[attr-defined]
    found = {row.text_hash: list(row.vector) for row in rows}
    missing = [key for key in wanted if key not in found]
    if missing and make_missing:
        try:
            vectors = embed_texts([wanted[key] for key in missing])
        except Exception:  # noqa: BLE001
            logger.warning("coach_playbook_embedding_failed count=%s", len(missing), exc_info=True)
            vectors = []
        for key, vector in zip(missing, vectors):
            db.add(CoachEmbedding(text_hash=key, model=model, vector=vector, created_at=datetime.utcnow()))
            found[key] = vector
        if vectors:
            try:
                db.commit()
            except Exception:  # noqa: BLE001  another request stored the same wording first
                db.rollback()
    return {text: found[key] for key, text in wanted.items() if key in found}


def similarity(left: list[float] | None, right: list[float] | None) -> float | None:
    if not left or not right or len(left) != len(right):
        return None
    return round(sum(a * b for a, b in zip(left, right)), 4)


def playbook_text(book: dict) -> str:
    return f"<coach_playbook title=\"{book['title']}\">\n{book['body'].strip()}\n</coach_playbook>"


def choose(playbooks: tuple[dict, ...] | list[dict], query: str, settings: dict) -> list[dict]:
    """The playbooks that go in, in order, each {book, score, how}. ``playbooks`` are On already; each may carry ``vector``."""
    chosen: list[dict] = []
    total = 0
    for book in playbooks:
        if book.get("enabled", True) and book["always"]:
            chosen.append({"book": book, "score": None, "how": "always"})
            total += len(playbook_text(book))
    vector = query_vector(query) if query else None
    scored = []
    for index, book in enumerate(playbooks):
        if book["always"] or not book.get("enabled", True):
            continue
        score = similarity(vector, book.get("vector"))
        if score is not None and score >= settings["min_similarity"]:
            scored.append((score, index, book))
    for score, _, book in sorted(scored, key=lambda item: (-item[0], item[1])):
        size = len(playbook_text(book))
        if total + size > settings["max_chars"]:
            break  # most similar first, until the next one would pass Max characters
        chosen.append({"book": book, "score": score, "how": "matched"})
        total += size
    return chosen


def search(playbooks: tuple[dict, ...] | list[dict], query: str, limit: int = SEARCH_RESULTS) -> list[dict]:
    """search_playbooks: the On playbooks closest in meaning to the query, closest first."""
    vector = query_vector(query)
    results = []
    for book in playbooks:
        if not book.get("enabled", True):
            continue
        score = similarity(vector, book.get("vector"))
        if score is not None:
            results.append({"playbook_uuid": book.get("playbook_uuid", ""), "title": book["title"], "score": score, "body": book["body"].strip()})
    return sorted(results, key=lambda item: -item["score"])[:limit]


def trace_entry(item: dict) -> dict:
    book = item["book"]
    return {"playbook_uuid": book.get("playbook_uuid", ""), "title": book["title"], "score": item["score"], "how": item["how"]}


def start_trace(chosen: list[dict]) -> dict:
    trace = {"playbooks": [trace_entry(item) for item in chosen], "searches": [], "started": time.time()}
    current_trace.set(trace)
    return trace


def note_search(query: str, results: list[dict]) -> None:
    trace = current_trace.get()
    if trace is None:
        trace = {"playbooks": [], "searches": []}
        current_trace.set(trace)
    trace["searches"].append({"query": query[:500], "results": [{key: item[key] for key in ("playbook_uuid", "title", "score")} for item in results]})
