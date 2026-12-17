"""CO-11 (DEV-374): playbooks matched by meaning, with the scores recorded on each reply.

Tests are named after the rules they prove, with fixed embeddings so the scores are known.
"""

import asyncio
import json
import math

import httpx
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlmodel import Session, SQLModel, create_engine, select

from src.db.coach import (
    CoachAgent,
    CoachEmbedding, CoachMatchingWrite, CoachPlaybook, CoachPlaybookWrite, CoachPolicy, CoachPolicyUpdate, CoachProviderKey,
    CoachRelease, CoachTest, CoachTestRun,
)
from src.db.users import PublicUser, User
from src.services.coach import playbook_match, playbook_search_tool, policy, releases

# Three directions in a tiny space: the score is the cosine between them.
VECTORS = {
    "the learner dreams of a long-shot career": [1.0, 0.0, 0.0],
    "the learner is anxious about exams": [0.0, 1.0, 0.0],
    "the learner wants to switch careers": [0.8, 0.6, 0.0],
    "the learner is short on money": [0.0, 0.0, 1.0],
    "I want to be a pro gamer": [1.0, 0.0, 0.0],
    "I'm freaking out about finals": [0.0, 1.0, 0.0],
}


@pytest.fixture(autouse=True)
def fixed_embeddings(monkeypatch):
    calls: list[str] = []

    def embed(texts):
        calls.extend(texts)
        return [VECTORS[text] for text in texts]

    monkeypatch.setattr(playbook_match, "embed_texts", embed)
    playbook_match._query_vector.cache_clear()
    playbook_match.current_trace.set(None)
    return calls


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine, tables=[
        User.__table__, CoachRelease.__table__, CoachAgent.__table__, CoachPolicy.__table__, CoachProviderKey.__table__, CoachPlaybook.__table__,
        CoachEmbedding.__table__, CoachTest.__table__, CoachTestRun.__table__,
    ])
    with Session(engine) as session:
        session.add(User(id=7, user_uuid="user_7", username="admin", email="admin@example.com", first_name="Pat", last_name="Admin"))
        session.commit()
        policy.seed_defaults(session)  # Method and Safety, always on
        yield session


def _admin() -> PublicUser:
    return PublicUser(id=7, user_uuid="user_7", username="admin", email="admin@example.com", first_name="Pat", last_name="Admin", is_superadmin=True)


def _save(db, title, used_when, body="Body.", **extra) -> str:
    return policy.save_playbook(db, _admin(), CoachPlaybookWrite(title=title, used_when=used_when, body=body, **extra))["playbook_uuid"]


def _titles(runtime, query) -> list[str]:
    return [item["book"]["title"] for item in playbook_match.choose(runtime.playbooks, query, runtime.matching)]


def test_CO11_R1_a_use_when_line_gets_its_embedding_when_saved_and_again_when_it_changes(db, fixed_embeddings):
    uuid = _save(db, "Long shots", "the learner dreams of a long-shot career")
    assert fixed_embeddings == ["the learner dreams of a long-shot career"]
    policy.save_playbook(db, _admin(), CoachPlaybookWrite(title="Long shots", used_when="the learner wants to switch careers", body="Body."), uuid)
    assert fixed_embeddings[-1] == "the learner wants to switch careers"
    stored = {row.text_hash for row in db.exec(select(CoachEmbedding)).all()}
    assert playbook_match.text_hash("the learner wants to switch careers") in stored
    book = next(book for book in policy.draft_runtime(db).playbooks if book["title"] == "Long shots")
    assert book["vector"] == VECTORS["the learner wants to switch careers"]


def test_CO11_R1_use_when_is_saved_as_one_line(db):
    uuid = _save(db, "Exams", "the learner is anxious\n   about exams")
    assert next(book for book in policy.policy_view(db)["playbooks"] if book["playbook_uuid"] == uuid)["used_when"] == "the learner is anxious about exams"


def test_CO11_R2_matching_defaults_to_055_and_12000_and_can_be_changed(db):
    assert policy.policy_view(db)["matching"] == {"min_similarity": 0.55, "max_chars": 12_000}
    view = policy.update_policy(db, _admin(), CoachPolicyUpdate(matching=CoachMatchingWrite(min_similarity=0.7, max_chars=4_000)))
    assert view["matching"] == {"min_similarity": 0.7, "max_chars": 4_000}
    assert policy.draft_runtime(db).matching == {"min_similarity": 0.7, "max_chars": 4_000}
    assert "Playbooks now need a similarity of 0.70" in releases.summary(db)["draft_changes"]
    with pytest.raises(ValidationError):
        CoachMatchingWrite(min_similarity=1.5)


def test_CO11_R3_always_on_first_then_the_closest_above_min_similarity_most_similar_first(db):
    _save(db, "Switching", "the learner wants to switch careers")  # 0.8 against "pro gamer"
    _save(db, "Long shots", "the learner dreams of a long-shot career")  # 1.0
    _save(db, "Exams", "the learner is anxious about exams")  # 0.0
    runtime = policy.draft_runtime(db)
    chosen = playbook_match.choose(runtime.playbooks, "I want to be a pro gamer", runtime.matching)
    assert [(item["book"]["title"], item["how"], item["score"]) for item in chosen] == [
        ("Method", "always", None), ("Safety", "always", None), ("Long shots", "matched", 1.0), ("Switching", "matched", 0.8)]


def test_CO11_R3_below_min_similarity_stays_out(db):
    _save(db, "Switching", "the learner wants to switch careers")  # 0.6 against "finals"
    policy.update_policy(db, _admin(), CoachPolicyUpdate(matching=CoachMatchingWrite(min_similarity=0.65)))
    assert _titles(policy.draft_runtime(db), "I'm freaking out about finals") == ["Method", "Safety"]


def test_CO11_R3_stops_before_the_next_playbook_would_pass_max_characters(db):
    always = sum(len(playbook_match.playbook_text(book)) for book in policy.draft_runtime(db).playbooks)
    _save(db, "Long shots", "the learner dreams of a long-shot career", body="x" * 600)
    _save(db, "Switching", "the learner wants to switch careers", body="short")
    policy.update_policy(db, _admin(), CoachPolicyUpdate(matching=CoachMatchingWrite(max_chars=max(500, always + 100))))
    # The closest (Long shots) would pass the cap, so nothing after it goes in either.
    assert _titles(policy.draft_runtime(db), "I want to be a pro gamer") == ["Method", "Safety"]


def test_CO11_R4_an_off_playbook_never_reaches_coach_always_on_or_not(db):
    _save(db, "Long shots", "the learner dreams of a long-shot career", body="Off text.", enabled=False)
    _save(db, "Pinned but off", "", body="Off always text.", always=True, enabled=False)
    runtime = policy.draft_runtime(db)
    assert "Off text." not in runtime.knowledge("I want to be a pro gamer")
    assert "Off always text." not in runtime.knowledge("")
    assert all(item["title"] not in {"Long shots", "Pinned but off"} for item in runtime.search_playbooks("I want to be a pro gamer"))


def test_CO11_R5_each_reply_records_which_playbooks_went_in_and_their_scores(db):
    _save(db, "Long shots", "the learner dreams of a long-shot career")
    policy.draft_runtime(db).knowledge("I want to be a pro gamer")
    trace = playbook_match.current_trace.get()
    assert [(item["title"], item["how"], item["score"]) for item in trace["playbooks"]] == [
        ("Method", "always", None), ("Safety", "always", None), ("Long shots", "matched", 1.0)]
    assert all(item["playbook_uuid"].startswith("coach_playbook_") for item in trace["playbooks"])


def test_CO11_R5_the_trace_is_saved_on_coachs_message(monkeypatch):
    from src.db.hub import HubConversationMessage
    from src.services import hub_conversations
    from src.tests.test_hub_conversations import _session

    with _session(monkeypatch) as session:
        playbook_match.current_trace.set({"playbooks": [{"playbook_uuid": "p1", "title": "Long shots", "score": 0.91, "how": "matched"}], "searches": []})
        hub_conversations.record_advice(
            session, org_id=7, user_id=11, conversation_uuid=None, user_content="I want to be a pro gamer", assistant_content="Let's look.",
            learner_resource_uuids=[], context_resource_uuids=[], suggested_resource_uuids=[], model="test", input_tokens=1, output_tokens=1,
        )
        messages = {row.role: row for row in session.exec(select(HubConversationMessage)).all()}
        assert messages["assistant"].coach_trace["playbooks"][0] == {"playbook_uuid": "p1", "title": "Long shots", "score": 0.91, "how": "matched"}
        assert messages["user"].coach_trace is None


def _openai_rounds(transport_log: list, rounds: list[dict]):
    def handler(request: httpx.Request) -> httpx.Response:
        transport_log.append(json.loads(request.content))
        return httpx.Response(200, json=rounds[len(transport_log) - 1])
    return httpx.MockTransport(handler)


def test_CO11_R6_coach_can_search_the_on_playbooks_by_meaning_mid_reply(db, monkeypatch):
    from src.services.hub_advisor import AdvisorMessage, OpenAIResponsesProvider

    _save(db, "Exams", "the learner is anxious about exams", body="Breathe, then plan the week.")
    _save(db, "Hidden", "the learner is anxious about exams", body="Never shown.", enabled=False)
    runtime = policy.draft_runtime(db)
    runtime.knowledge("hello")  # the reply's trace starts here
    sent: list = []
    rounds = [
        {"output": [{"type": "function_call", "name": "search_playbooks", "call_id": "c1", "arguments": json.dumps({"query": "I'm freaking out about finals"})}],
         "usage": {"input_tokens": 10, "output_tokens": 2}},
        {"output": [{"type": "message", "content": [{"type": "output_text", "text": "Let's take finals one day at a time."}]}],
         "usage": {"input_tokens": 30, "output_tokens": 8}},
    ]
    real_client = httpx.AsyncClient
    monkeypatch.setattr(playbook_search_tool.httpx, "AsyncClient", lambda **kwargs: real_client(transport=_openai_rounds(sent, rounds)))
    provider = OpenAIResponsesProvider("sk-test", "gpt-test", client=playbook_search_tool.PlaybookSearchClient(runtime.search_playbooks))
    result = asyncio.run(provider.respond([AdvisorMessage(role="user", content="finals help")], "x" * 64))
    assert result.text == "Let's take finals one day at a time."
    assert (result.input_tokens, result.output_tokens) == (40, 10)
    assert any(tool.get("name") == "search_playbooks" for tool in sent[0]["tools"])
    answer = json.loads(sent[1]["input"][-1]["output"])
    assert [item["title"] for item in answer["playbooks"]][0] == "Exams" and "Never shown." not in json.dumps(answer)
    assert playbook_match.current_trace.get()["searches"][0]["results"][0]["title"] == "Exams"


def test_CO11_R6_a_forced_tool_turn_gets_no_search_tool(db, monkeypatch):
    sent: list = []
    real_client = httpx.AsyncClient
    monkeypatch.setattr(playbook_search_tool.httpx, "AsyncClient", lambda **kwargs: real_client(transport=_openai_rounds(sent, [{"output": [], "usage": {}}])))
    client = playbook_search_tool.PlaybookSearchClient(lambda query: [])
    asyncio.run(client.post("https://api.openai.com/v1/responses", json={"tools": [{"type": "function", "name": "draft_goal"}], "tool_choice": {"type": "function", "name": "draft_goal"}}))
    assert [tool["name"] for tool in sent[0]["tools"]] == ["draft_goal"]


def test_CO11_scores_are_cosine_similarity():
    assert playbook_match.similarity([1.0, 0.0], [math.sqrt(0.5), math.sqrt(0.5)]) == pytest.approx(0.7071, abs=1e-4)
    assert playbook_match.similarity(None, [1.0]) is None


def test_CO11_only_platform_admins_change_matching():
    from src.routers.coach_admin import router
    from src.security.superadmin import require_superadmin

    assert any(dep.dependency is require_superadmin for dep in router.dependencies)
    org_admin = PublicUser(id=8, user_uuid="user_8", username="org", email="org@example.com", first_name="O", last_name="A", is_superadmin=False)
    engine = create_engine("sqlite:///:memory:")
    SQLModel.metadata.create_all(engine, tables=[User.__table__])
    with Session(engine) as session:
        session.add(User(id=8, user_uuid="user_8", username="org", email="org@example.com", first_name="O", last_name="A"))
        session.commit()
        with pytest.raises(HTTPException) as refused:
            asyncio.run(require_superadmin(current_user=org_admin, db_session=session))
    assert refused.value.status_code == 403


def test_CO11_a_playbook_with_no_use_when_line_is_never_matched(db, fixed_embeddings):
    _save(db, "Untitled", "")
    assert fixed_embeddings == []
    assert _titles(policy.draft_runtime(db), "I want to be a pro gamer") == ["Method", "Safety"]
