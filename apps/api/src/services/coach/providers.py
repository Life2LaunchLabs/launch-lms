"""The models Coach runs on: a provider for each moment, on the tier, key and abilities the policy sets."""

from __future__ import annotations

from sqlmodel import Session

from src.services.coach import reply_stream
from src.services.coach.policy import CoachModel, runtime as coach_runtime
from src.services.hub_advisor import (
    MEMORY_EXTRACTOR_INSTRUCTIONS,
    AdvisorProvider,
    AdvisorUnavailable,
    AnthropicMessagesProvider,
    OpenAIResponsesProvider,
    _ui_test_provider,
)

# Each chat tool is offered only while its ability is on.
TOOL_ABILITIES = {"navigation": "open_pages", "questions": "ask_questions", "goal_edit": "plan_goals"}


def provider_for(model: CoachModel, **options) -> "AdvisorProvider":
    cls = AnthropicMessagesProvider if model.provider == "anthropic" else OpenAIResponsesProvider
    return cls(model.api_key, model.model, advanced=model.settings, **options)


def configured_advisor_provider(db_session: Session, edit_scope: str | None = None, query: str = "") -> AdvisorProvider:
    """Coach for a chat turn: matching knowledge and the trigger's routine, on the routine's tier."""
    fixture = _ui_test_provider(edit_scope=edit_scope)
    policy = coach_runtime(db_session)
    reply_stream.status("Checking playbooks…")  # CO-12 R2
    if fixture:
        policy.knowledge(query)  # the fixture writes no prompt, but the reply still records its playbooks (CO-11 R5)
        return _Replayed(fixture) if reply_stream.streaming() else fixture
    if not policy.enabled:
        raise AdvisorUnavailable("Coach is not configured or enabled.")
    return chat_provider(policy, edit_scope, query)


def chat_provider(policy, edit_scope: str | None = None, query: str = "") -> AdvisorProvider:
    """The chat provider a policy (live or draft) gives a turn."""
    triggers = ("learner_message", "planning_session") if edit_scope and not edit_scope.startswith("goal_draft") else ("learner_message",)
    tier = max((policy.tier_for(trigger) for trigger in triggers), key=("fast", "standard", "deep").index)
    try:
        model = policy.model(tier)
    except RuntimeError as error:
        raise AdvisorUnavailable(str(error)) from None
    tools = frozenset(tool for tool, ability in TOOL_ABILITIES.items() if policy.can(ability))
    from src.services.coach.playbook_search_tool import PlaybookSearchClient

    # search_playbooks (CO-11 R6) rides on the provider's requests; it's offered whenever other tools are.
    return provider_for(model, instructions=policy.instructions(*triggers, query=query), edit_scope=edit_scope, tools=tools,
                        client=PlaybookSearchClient(policy.search_playbooks))


class _Replayed:
    """A fixture reply streamed a few words at a time (local checks of CO-12 only)."""

    def __init__(self, fixture):
        self.fixture = fixture

    async def respond(self, messages, safety_identifier):
        reply_stream.status("Thinking…")
        result = await self.fixture.respond(messages, safety_identifier)
        await reply_stream.replay(result.text)
        return result


def configured_memory_provider(db_session: Session) -> AdvisorProvider:
    fixture = _ui_test_provider(memory=True)
    if fixture:
        return fixture
    policy = coach_runtime(db_session)
    if not policy.enabled:
        raise AdvisorUnavailable("Coach is not configured or enabled.")
    try:
        model = policy.model("fast")
    except RuntimeError as error:
        raise AdvisorUnavailable(str(error)) from None
    return provider_for(
        CoachModel(model.provider, model.api_key, model.model, {**model.settings, "max_output_tokens": 500}),
        instructions=MEMORY_EXTRACTOR_INSTRUCTIONS, allow_actions=False,
    )
