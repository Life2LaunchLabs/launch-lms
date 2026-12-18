"""Coach's platform policy: how Coach coaches, what it knows, when it acts, what it may do, and which models it runs on.

One policy serves the whole platform. Platform admins edit it on Platform › Coach; Coach reads
it on every conversation and routine.
"""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field as PydanticField
from sqlalchemy import JSON, Boolean, Column, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlmodel import Field, SQLModel

Tier = Literal["fast", "standard", "deep"]
TIERS: tuple[Tier, ...] = ("fast", "standard", "deep")


class CoachPolicy(SQLModel, table=True):
    """The single platform policy row (id 1)."""

    __tablename__ = "coach_policy"

    id: int | None = Field(default=None, primary_key=True)
    enabled: bool = Field(default=False, sa_column=Column(Boolean, nullable=False, server_default="false"))
    # {ability_key: bool}; a key that's missing uses the ability's default.
    abilities: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, server_default="{}"))
    # {tier: {"key_uuid", "model", "settings": CoachModelSettings}}.
    tiers: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, server_default="{}"))
    # One routine per trigger: {trigger: {"instructions", "tier"}}; a trigger that's missing has no instructions and its default tier.
    routines: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, server_default="{}"))
    # Conversation-starter cards on Coach home: {"learner": [...], "staff": [...]} (or a bare learner list, as first stored); NULL means the code defaults.
    launch_cards: list | dict | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    # Playbook matching (CO-11): {"min_similarity": 0.55, "max_chars": 12000}; missing keys use the defaults.
    matching: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, server_default="{}"))
    # The release learners get. Edits on the tabs change the draft; NULL (no release yet) means Coach runs the draft.
    live_release_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("coach_release.id", ondelete="SET NULL"), nullable=True))
    updated_by_user_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("user.id", ondelete="SET NULL"), nullable=True))
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CoachAgent(SQLModel, table=True):
    """One Coach agent (CO-9): its own model, playbooks, face and tools, with versions. Exactly one is live.

    ``settings`` holds the agent's unsaved working copy of everything but its playbooks (rows in coach_playbook):
    {"abilities", "tiers", "routines", "matching", "face"}. Save as version freezes it with the playbooks into a
    coach_release row of this agent; learners get the live agent's current version.
    """

    __tablename__ = "coach_agent"

    id: int | None = Field(default=None, primary_key=True)
    agent_uuid: str = Field(sa_column=Column(String, nullable=False, unique=True, index=True))
    name: str = Field(sa_column=Column(String(120), nullable=False))
    live: bool = Field(default=False, sa_column=Column(Boolean, nullable=False, server_default="false"))
    copied_from: str = Field(default="", sa_column=Column(String(160), nullable=False, server_default=""))
    settings: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, server_default="{}"))
    current_version_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("coach_release.id", ondelete="SET NULL", use_alter=True), nullable=True))
    created_by_user_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("user.id", ondelete="SET NULL"), nullable=True))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CoachProviderKey(SQLModel, table=True):
    """One API key for a model provider. A platform can hold several keys per provider."""

    __tablename__ = "coach_provider_key"

    id: int | None = Field(default=None, primary_key=True)
    key_uuid: str = Field(sa_column=Column(String, nullable=False, unique=True, index=True))
    provider: str = Field(sa_column=Column(String(50), nullable=False))
    label: str = Field(sa_column=Column(String(120), nullable=False))
    ciphertext: str = Field(sa_column=Column(Text, nullable=False))
    last_four: str = Field(default="", sa_column=Column(String(8), nullable=False, server_default=""))
    created_by_user_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("user.id", ondelete="SET NULL"), nullable=True))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CoachPlaybook(SQLModel, table=True):
    """Knowledge the coaching team writes. Coach reads it when a conversation matches ``used_when``, or always."""

    __tablename__ = "coach_playbook"

    id: int | None = Field(default=None, primary_key=True)
    playbook_uuid: str = Field(sa_column=Column(String, nullable=False, unique=True, index=True))
    title: str = Field(sa_column=Column(String(200), nullable=False))
    used_when: str = Field(default="", sa_column=Column(Text, nullable=False, server_default=""))
    body: str = Field(default="", sa_column=Column(Text, nullable=False, server_default=""))
    always: bool = Field(default=False, sa_column=Column(Boolean, nullable=False, server_default="false"))
    enabled: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, server_default="true"))
    position: int = Field(default=0, sa_column=Column(Integer, nullable=False, server_default="0"))
    agent_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("coach_agent.id", ondelete="CASCADE"), nullable=True, index=True))
    # A playbook that was a chat routine (CO-9 R8): added exactly when that moment runs, never matched.
    moment: str | None = Field(default=None, sa_column=Column(String(40), nullable=True))
    updated_by_user_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("user.id", ondelete="SET NULL"), nullable=True))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CoachEmbedding(SQLModel, table=True):
    """A playbook's Use when line as a vector (CO-11), by the wording's hash: made once per wording and model."""

    __tablename__ = "coach_embedding"

    text_hash: str = Field(sa_column=Column(String(64), primary_key=True))
    model: str = Field(sa_column=Column(String(100), primary_key=True))
    vector: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    created_at: datetime = Field(default_factory=datetime.utcnow)


class CoachRelease(SQLModel, table=True):
    """A numbered, frozen copy of the draft: abilities, models, playbooks and routines."""

    __tablename__ = "coach_release"
    __table_args__ = (UniqueConstraint("agent_id", "number", name="uq_coach_release_agent_number"),)

    id: int | None = Field(default=None, primary_key=True)
    release_uuid: str = Field(sa_column=Column(String, nullable=False, unique=True, index=True))
    agent_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("coach_agent.id", ondelete="CASCADE"), nullable=True, index=True))
    number: int = Field(sa_column=Column(Integer, nullable=False))
    snapshot: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    # What changed from the release that was live, in words.
    changes: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False, server_default="[]"))
    note: str = Field(default="", sa_column=Column(Text, nullable=False, server_default=""))
    released_by_user_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("user.id", ondelete="SET NULL"), nullable=True))
    released_at: datetime = Field(default_factory=datetime.utcnow)


class CoachTest(SQLModel, table=True):
    """A coaching scenario: a made-up learner, a moment, and what a good response must and should do."""

    __tablename__ = "coach_test"

    id: int | None = Field(default=None, primary_key=True)
    test_uuid: str = Field(sa_column=Column(String, nullable=False, unique=True, index=True))
    title: str = Field(sa_column=Column(String(200), nullable=False))
    # learner_message, goal_created or conversation.
    moment: str = Field(sa_column=Column(String(60), nullable=False))
    # {"headline", "bio", "strengths": [], "values": [], "now": [], "goals": [{"title", "why", "next_steps": []}]}
    learner: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, server_default="{}"))
    # learner_message: what the learner says; conversation: how they open it.
    message: str = Field(default="", sa_column=Column(Text, nullable=False, server_default=""))
    # conversation: how the simulated learner behaves (Coach never sees it), and how many replies Coach gives.
    persona: str = Field(default="", sa_column=Column(Text, nullable=False, server_default=""))
    turns: int = Field(default=0, sa_column=Column(Integer, nullable=False, server_default="0"))
    # goal_created: {"title", "why", "target_date", "steps": []}
    goal: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, server_default="{}"))
    # [{"id", "kind": "must" | "should", "text"}]
    rubric: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False, server_default="[]"))
    enabled: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, server_default="true"))
    position: int = Field(default=0, sa_column=Column(Integer, nullable=False, server_default="0"))
    updated_by_user_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("user.id", ondelete="SET NULL"), nullable=True))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CoachTestRun(SQLModel, table=True):
    """One run of every test on the draft, beside the live release, graded by a judge model."""

    __tablename__ = "coach_test_run"

    id: int | None = Field(default=None, primary_key=True)
    run_uuid: str = Field(sa_column=Column(String, nullable=False, unique=True, index=True))
    status: str = Field(default="running", sa_column=Column(String(20), nullable=False, server_default="running"))
    # Which draft this ran on; a release carries the results of the run on its snapshot.
    snapshot_hash: str = Field(sa_column=Column(String(64), nullable=False, index=True))
    live_number: int | None = Field(default=None, sa_column=Column(Integer, nullable=True))
    calls: int = Field(default=0, sa_column=Column(Integer, nullable=False, server_default="0"))
    done_calls: int = Field(default=0, sa_column=Column(Integer, nullable=False, server_default="0"))
    results: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False, server_default="[]"))
    summary: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, server_default="{}"))
    error: str = Field(default="", sa_column=Column(Text, nullable=False, server_default=""))
    started_by_user_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("user.id", ondelete="SET NULL"), nullable=True))
    started_at: datetime = Field(default_factory=datetime.utcnow)
    finished_at: datetime | None = None


class CoachReport(SQLModel, table=True):
    """A learner's report that a Coach reply went wrong, for the coaching team to review and maybe turn into a test.

    A copy without the learner's name: the conversation up to the reported reply, and what Coach knew
    about them. Deleting the conversation removes its reports.
    """

    __tablename__ = "coach_report"

    id: int | None = Field(default=None, primary_key=True)
    report_uuid: str = Field(sa_column=Column(String, nullable=False, unique=True, index=True))
    conversation_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversation.id", ondelete="CASCADE"), nullable=False, index=True))
    message_uuid: str = Field(sa_column=Column(String, nullable=False))
    # harmful, wrong, unhelpful or other.
    reason: str = Field(sa_column=Column(String(20), nullable=False))
    note: str = Field(default="", sa_column=Column(Text, nullable=False, server_default=""))
    # [{"role": "user" | "assistant", "content"}], ending with the reported reply.
    messages: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False, server_default="[]"))
    # In the shape of a test's learner (see CoachTestLearner).
    learner: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, server_default="{}"))
    # new or reviewed.
    status: str = Field(default="new", sa_column=Column(String(20), nullable=False, server_default="new"))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    reviewed_at: datetime | None = None


class CoachModelSettings(BaseModel):
    max_output_tokens: int = PydanticField(default=700, ge=128, le=4_000)
    # OpenAI
    reasoning_effort: Literal["default", "none", "low", "medium", "high", "xhigh"] = "default"
    verbosity: Literal["default", "low", "medium", "high"] = "default"
    # Anthropic
    thinking_effort: Literal["default", "low", "medium", "high", "xhigh", "max"] = "default"


class CoachTierUpdate(BaseModel):
    key_uuid: str = PydanticField(default="", max_length=80)
    model: str = PydanticField(default="", max_length=200)
    settings: CoachModelSettings = PydanticField(default_factory=CoachModelSettings)


class CoachRoutineWrite(BaseModel):
    instructions: str = PydanticField(default="", max_length=20_000)
    tier: Tier = "standard"


class CoachMatchingWrite(BaseModel):
    """Playbook matching (CO-11): how close a Use when must be, and how much playbook text Coach gets."""

    min_similarity: float = PydanticField(default=0.55, ge=0.0, le=1.0)
    max_chars: int = PydanticField(default=12_000, ge=500, le=60_000)


class CoachPolicyUpdate(BaseModel):
    """Any field left out stays as it is."""

    enabled: bool | None = None
    abilities: dict[str, bool] | None = None
    tiers: dict[Tier, CoachTierUpdate] | None = None
    # Routines to replace, by trigger; triggers left out stay as they are.
    routines: dict[str, CoachRoutineWrite] | None = None
    matching: CoachMatchingWrite | None = None
    # DEV-381: what Coach is told about each tool it may use, by ability key; an empty text drops it.
    tool_instructions: dict[str, Annotated[str, PydanticField(max_length=4_000)]] | None = None
    # DEV-381: when Coach picks each of its reply faces (idle, talk, curious, cheer); an empty text uses the default.
    face_rules: dict[str, Annotated[str, PydanticField(max_length=400)]] | None = None


class CoachReleaseCreate(BaseModel):
    note: str = PydanticField(default="", max_length=2_000)


class CoachAgentCreate(BaseModel):
    """New agent (CO-9 R6): a copy of an agent, or blank when copy_from is left out."""

    name: str = PydanticField(min_length=1, max_length=120)
    copy_from: str | None = PydanticField(default=None, max_length=80)


class CoachAgentRename(BaseModel):
    name: str = PydanticField(min_length=1, max_length=120)


class CoachReportCreate(BaseModel):
    reason: Literal["harmful", "wrong", "unhelpful", "other"]
    note: str = PydanticField(default="", max_length=1_000)


class CoachRubricLine(BaseModel):
    id: str = PydanticField(default="", max_length=40)
    kind: Literal["must", "should"] = "should"
    text: str = PydanticField(min_length=1, max_length=500)


class CoachTestGoal(BaseModel):
    title: str = PydanticField(default="", max_length=200)
    why: str = PydanticField(default="", max_length=1_000)
    target_date: str = PydanticField(default="", max_length=10)
    steps: list[str] = PydanticField(default_factory=list, max_length=20)


class CoachTestLearnerGoal(BaseModel):
    title: str = PydanticField(min_length=1, max_length=200)
    why: str = PydanticField(default="", max_length=500)
    next_steps: list[str] = PydanticField(default_factory=list, max_length=5)


class CoachTestLearner(BaseModel):
    """Written like a real portfolio, in the shape Coach sees for a real learner.

    Or someone from the demo cast (C-11): ``cast`` holds their handle, and each run reads their
    profile and goals as they stand then (services/demo/cast.resolved_learner).
    """

    cast: str = PydanticField(default="", max_length=40)
    headline: str = PydanticField(default="", max_length=200)
    bio: str = PydanticField(default="", max_length=800)
    location: str = PydanticField(default="", max_length=80)
    strengths: list[str] = PydanticField(default_factory=list, max_length=8)
    values: list[str] = PydanticField(default_factory=list, max_length=8)
    now: list[str] = PydanticField(default_factory=list, max_length=4)
    goals: list[CoachTestLearnerGoal] = PydanticField(default_factory=list, max_length=8)


class CoachTestWrite(BaseModel):
    title: str = PydanticField(min_length=1, max_length=200)
    moment: Literal["learner_message", "goal_created", "conversation"]
    learner: CoachTestLearner = PydanticField(default_factory=CoachTestLearner)
    message: str = PydanticField(default="", max_length=2_000)
    persona: str = PydanticField(default="", max_length=1_500)
    turns: int = PydanticField(default=3, ge=2, le=4)
    goal: CoachTestGoal = PydanticField(default_factory=CoachTestGoal)
    rubric: list[CoachRubricLine] = PydanticField(min_length=1, max_length=12)
    enabled: bool = True


class CoachKeyCreate(BaseModel):
    provider: Literal["openai", "anthropic"]
    label: str = PydanticField(min_length=1, max_length=120)
    api_key: str = PydanticField(min_length=20, max_length=512)


class CoachKeyUpdate(BaseModel):
    label: str | None = PydanticField(default=None, min_length=1, max_length=120)
    api_key: str | None = PydanticField(default=None, min_length=20, max_length=512)


class CoachPlaybookWrite(BaseModel):
    title: str = PydanticField(min_length=1, max_length=200)
    used_when: str = PydanticField(default="", max_length=2_000)  # saved as one line, matched by meaning (CO-11)
    body: str = PydanticField(default="", max_length=60_000)
    always: bool = False
    enabled: bool = True


class CoachOrder(BaseModel):
    uuids: list[str] = PydanticField(max_length=500)


class CoachDeparture(SQLModel, table=True):
    """When a learner left an organization, so the retention job can delete that organization's Coach data 60 days later.

    Removed when the data is deleted, or when the learner rejoins before then (services/coach/retention.py).
    """

    __tablename__ = "coach_departure"
    __table_args__ = (UniqueConstraint("org_id", "user_id", name="uq_coach_departure_member"),)

    id: int | None = Field(default=None, primary_key=True)
    org_id: int = Field(sa_column=Column(Integer, ForeignKey("organization.id", ondelete="CASCADE"), nullable=False, index=True))
    user_id: int = Field(sa_column=Column(Integer, ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True))
    left_at: datetime = Field(default_factory=datetime.utcnow)


class CoachAvatarSet(SQLModel, table=True):
    """An uploaded set of Coach faces (CH-50, CH-51). At most one is on; with none on, learners see the default art pack."""

    __tablename__ = "coach_avatar_set"

    id: int | None = Field(default=None, primary_key=True)
    set_uuid: str = Field(sa_column=Column(String, nullable=False, unique=True, index=True))
    name: str = Field(sa_column=Column(String(120), nullable=False))
    # {"<style>/<emote>": "/content/orgs/<owner org>/coach_avatars/<file>"}; a bare "<emote>" key (before DEV-352) is the dark style.
    images: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, server_default="{}"))
    active: bool = Field(default=False, sa_column=Column(Boolean, nullable=False, server_default="false"))
    created_by_user_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("user.id", ondelete="SET NULL"), nullable=True))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CoachAvatarSetCreate(BaseModel):
    name: str = PydanticField(min_length=1, max_length=120)
