"""CO-3 (DEV-303) and C-4 (DEV-312): Coach memory the learner can trust and fix.

Tests are named after the rules they prove. CH-40 is a safety rule, so its API tests try the forbidden thing:
teaching Coach a deleted fact again from a message written before the delete, and acting as the wrong person.
"""

from datetime import datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

from src.core.events.database import get_db_session
from src.db.hub import (
    HubConversation,
    HubConversationMessage,
    HubConversationMessageMemory,
    HubMemory,
    HubMemoryDeletion,
    HubMemoryPreference,
    HubMemorySource,
)
from src.db.organizations import Organization  # noqa: F401
from src.db.users import PublicUser, User  # noqa: F401
from src.services import hub_memory
from src.services.coach.memory_deletions import deletion_key

ORG, LEARNER, OTHER = 7, 11, 12
FACT = "Works at the bike shop on Saturdays"


@pytest.fixture
def db(monkeypatch):
    monkeypatch.setattr(hub_memory, "require_org_membership", lambda *_args: None)
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine, tables=[
        HubConversation.__table__, HubConversationMessage.__table__, HubMemoryPreference.__table__,
        HubMemory.__table__, HubMemorySource.__table__, HubConversationMessageMemory.__table__,
        HubMemoryDeletion.__table__,
    ])
    with Session(engine) as session:
        yield session


def _message(db: Session, user_id: int, uuid: str, content: str, at: datetime) -> str:
    conversation = db.exec(select(HubConversation).where(HubConversation.user_id == user_id)).first()
    if conversation is None:
        conversation = HubConversation(conversation_uuid=f"conversation_{user_id}", org_id=ORG, user_id=user_id, title="Chat")
        db.add(conversation)
        db.flush()
    count = len(db.exec(select(HubConversationMessage).where(HubConversationMessage.conversation_id == conversation.id)).all())
    db.add(HubConversationMessage(
        message_uuid=uuid, conversation_id=int(conversation.id), sequence=count + 1, role="user", content=content, created_at=at,
    ))
    db.commit()
    return uuid


def _learn(db: Session, user_id: int, message_uuid: str, content: str = FACT, **extra) -> list[dict]:
    return hub_memory.apply_memory_candidates(
        db, org_id=ORG, user_id=user_id, message_uuid=message_uuid,
        candidates=[{"category": "background", "content": content, **extra}], extraction_model="test",
    )


def _facts(db: Session, user_id: int) -> list[str]:
    return [item["content"] for item in hub_memory.list_memories(db, ORG, user_id)]


def _client(db: Session, as_user: int) -> TestClient:
    from src.routers import hub
    from src.security.auth import get_current_user

    app = FastAPI()
    app.include_router(hub.router, prefix="/hub")
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: PublicUser(
        id=as_user, user_uuid=f"user_{as_user}", username=f"u{as_user}", email=f"u{as_user}@example.com", first_name="U", last_name="L",
    )
    return TestClient(app)


def _earlier() -> datetime:
    return datetime.utcnow() - timedelta(hours=1)


def test_CH40_api_a_deleted_fact_is_never_learned_again_from_a_message_before_the_delete(db):
    old = _message(db, LEARNER, "message_old", "I work at the bike shop on Saturdays", _earlier())
    memory = _learn(db, LEARNER, old)[0]
    with _client(db, LEARNER) as client:
        assert client.delete(f"/hub/memory/{memory['memory_uuid']}", params={"org_id": ORG}).status_code == 204
    assert _learn(db, LEARNER, old) == []
    assert _learn(db, LEARNER, old, "on Saturdays works at the bike shop") == []  # the same fact, reworded
    assert _facts(db, LEARNER) == []


def test_CH40_api_a_fact_cleared_with_clear_all_or_forgotten_in_chat_stays_forgotten_too(db):
    old = _message(db, LEARNER, "message_old", "bike shop", _earlier())
    _learn(db, LEARNER, old)
    with _client(db, LEARNER) as client:
        assert client.delete("/hub/memory", params={"org_id": ORG}).status_code == 204
    assert _learn(db, LEARNER, old) == []
    other = _message(db, LEARNER, "message_two", "I like drawing", _earlier())
    drawing = _learn(db, LEARNER, other, "Likes drawing")[0]
    _learn(db, LEARNER, _message(db, LEARNER, "message_forget", "forget that I like drawing", datetime.utcnow()),
           "Likes drawing", action="forget", memory_uuid=drawing["memory_uuid"])
    assert _learn(db, LEARNER, other, "Likes drawing") == []


def test_CH40_api_coach_learns_a_deleted_fact_again_only_when_the_learner_says_it_again(db):
    memory = _learn(db, LEARNER, _message(db, LEARNER, "message_old", "bike shop", _earlier()))[0]
    with _client(db, LEARNER) as client:
        client.delete(f"/hub/memory/{memory['memory_uuid']}", params={"org_id": ORG})
    again = _message(db, LEARNER, "message_new", "I work at the bike shop on Saturdays", datetime.utcnow() + timedelta(seconds=1))
    assert [item["content"] for item in _learn(db, LEARNER, again)] == [FACT]
    assert _facts(db, LEARNER) == [FACT]


def test_CH40_api_another_person_can_neither_delete_a_learners_fact_nor_block_it(db):
    memory = _learn(db, LEARNER, _message(db, LEARNER, "message_old", "bike shop", _earlier()))[0]
    with _client(db, OTHER) as client:
        assert client.delete(f"/hub/memory/{memory['memory_uuid']}", params={"org_id": ORG}).status_code == 404
        assert client.get("/hub/memory", params={"org_id": ORG}).json()["memories"] == []
    assert _facts(db, LEARNER) == [FACT]
    assert db.exec(select(HubMemoryDeletion)).all() == []
    # Someone else forgetting the same words leaves the learner's own learning alone.
    theirs = _learn(db, OTHER, _message(db, OTHER, "message_theirs", "bike shop", _earlier()))[0]
    with _client(db, OTHER) as client:
        client.delete(f"/hub/memory/{theirs['memory_uuid']}", params={"org_id": ORG})
    hub_memory.delete_memory(db, memory["memory_uuid"], ORG, LEARNER)
    assert [item["content"] for item in _learn(db, LEARNER, _message(db, LEARNER, "message_new", "bike shop", datetime.utcnow() + timedelta(seconds=1)))] == [FACT]


def test_C4_the_record_of_a_deleted_fact_keeps_no_words(db):
    memory = _learn(db, LEARNER, _message(db, LEARNER, "message_old", "bike shop", _earlier()))[0]
    hub_memory.delete_memory(db, memory["memory_uuid"], ORG, LEARNER)
    record = db.exec(select(HubMemoryDeletion)).one()
    assert (record.org_id, record.user_id, record.deleted_from) == (ORG, LEARNER, "learner")
    assert record.key_hash == deletion_key(hub_memory._normalize(FACT))
    assert "bike" not in " ".join(str(value) for value in record.model_dump().values())


def test_CH41_api_the_learner_sees_and_fixes_what_coach_remembers(db):
    memory = _learn(db, LEARNER, _message(db, LEARNER, "message_old", "bike shop", _earlier()))[0]
    with _client(db, LEARNER) as client:
        assert [item["content"] for item in client.get("/hub/memory", params={"org_id": ORG}).json()["memories"]] == [FACT]
        fixed = client.patch(f"/hub/memory/{memory['memory_uuid']}", params={"org_id": ORG}, json={"content": "Works at the library"})
        assert fixed.status_code == 200 and fixed.json()["content"] == "Works at the library"
    with _client(db, OTHER) as client:
        assert client.patch(f"/hub/memory/{memory['memory_uuid']}", params={"org_id": ORG}, json={"content": "x"}).status_code == 404
    assert _facts(db, LEARNER) == ["Works at the library"]


def test_CH43_a_correction_in_chat_changes_the_fact_says_what_it_was_and_can_be_undone(db):
    memory = _learn(db, LEARNER, _message(db, LEARNER, "message_old", "bike shop", _earlier()))[0]
    change = _learn(db, LEARNER, _message(db, LEARNER, "message_fix", "Actually I quit, I work at the library now", datetime.utcnow()),
                    "Works at the library on Saturdays", action="update", memory_uuid=memory["memory_uuid"])[0]
    assert change["relationship"] == "updated"
    assert change["content"] == "Works at the library on Saturdays"
    assert change["previous_content"] == FACT
    # Undo puts the earlier words back, as an edit by the learner.
    with _client(db, LEARNER) as client:
        undone = client.patch(f"/hub/memory/{memory['memory_uuid']}", params={"org_id": ORG}, json={"content": change["previous_content"]})
    assert undone.status_code == 200
    assert _facts(db, LEARNER) == [FACT]
