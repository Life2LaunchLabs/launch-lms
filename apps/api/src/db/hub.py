from datetime import datetime

from sqlalchemy import JSON, Boolean, Column, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlmodel import Field, SQLModel


class HubConversation(SQLModel, table=True):
    """A private Coach thread owned by one learner inside one organization."""

    __tablename__ = "hubconversation"
    __table_args__ = (Index("ix_hubconversation_owner_recent", "org_id", "user_id", "updated_at"),)

    id: int | None = Field(default=None, primary_key=True)
    conversation_uuid: str = Field(index=True, unique=True)
    org_id: int = Field(sa_column=Column(Integer, ForeignKey("organization.id", ondelete="CASCADE"), nullable=False, index=True))
    user_id: int = Field(sa_column=Column(Integer, ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True))
    title: str
    created_at: datetime = Field(default_factory=datetime.utcnow, index=True)
    updated_at: datetime = Field(default_factory=datetime.utcnow, index=True)
    archived_at: datetime | None = Field(default=None, index=True)


class HubConversationContext(SQLModel, table=True):
    """One tag on a learner's Coach chat: a context whose Coach room lists it (CN-73).

    ``context_key`` is ``plan:<goal_uuid>``, ``portfolio``, ``group:<usergroup_uuid>`` or ``org``, the same keys the
    context threads use. Tags only decide which Coach rooms list a chat; the chat itself never moves. A chat with no
    tags is Unfiled."""

    __tablename__ = "hubconversationcontext"
    __table_args__ = (UniqueConstraint("conversation_id", "context_key", name="uq_hubconversationcontext_key"),)

    id: int | None = Field(default=None, primary_key=True)
    conversation_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversation.id", ondelete="CASCADE"), nullable=False, index=True))
    context_key: str = Field(sa_column=Column(String(160), nullable=False, index=True))
    created_at: datetime = Field(default_factory=datetime.utcnow)


class HubConversationMessage(SQLModel, table=True):
    __tablename__ = "hubconversationmessage"
    __table_args__ = (UniqueConstraint("conversation_id", "sequence", name="uq_hubconversationmessage_sequence"),)

    id: int | None = Field(default=None, primary_key=True)
    message_uuid: str = Field(index=True, unique=True)
    conversation_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversation.id", ondelete="CASCADE"), nullable=False, index=True))
    sequence: int = Field(index=True)
    role: str = Field(sa_column=Column(String(16), nullable=False))
    kind: str = Field(default="chat", sa_column=Column(String(16), nullable=False))
    content: str = Field(sa_column=Column(Text, nullable=False))
    page_context: dict | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    suggested_actions: list | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    model: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    # The face Coach picked for this reply (CH-52); NULL on learner messages and older replies.
    emote: str | None = Field(default=None, sa_column=Column(String(16), nullable=True))
    # On Coach's replies (CO-11): the playbooks that went in with their scores, and any playbook searches.
    coach_trace: dict | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    created_at: datetime = Field(default_factory=datetime.utcnow, index=True)


class HubConversationMessageResource(SQLModel, table=True):
    __tablename__ = "hubconversationmessageresource"
    __table_args__ = (UniqueConstraint("message_id", "resource_uuid", name="uq_hubconversationmessage_resource"),)

    id: int | None = Field(default=None, primary_key=True)
    message_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversationmessage.id", ondelete="CASCADE"), nullable=False, index=True))
    resource_uuid: str = Field(index=True)
    display_order: int = 0
    label: str


class HubConversationResource(SQLModel, table=True):
    __tablename__ = "hubconversationresource"
    __table_args__ = (UniqueConstraint("conversation_id", "resource_uuid", name="uq_hubconversation_resource"),)

    id: int | None = Field(default=None, primary_key=True)
    conversation_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversation.id", ondelete="CASCADE"), nullable=False, index=True))
    resource_uuid: str = Field(index=True)
    display_order: int = 0
    active: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, default=True))


class HubMemoryPreference(SQLModel, table=True):
    """A learner's memory choice inside one organization."""

    __tablename__ = "hubmemorypreference"
    __table_args__ = (UniqueConstraint("org_id", "user_id", name="uq_hubmemorypreference_owner"),)

    id: int | None = Field(default=None, primary_key=True)
    org_id: int = Field(sa_column=Column(Integer, ForeignKey("organization.id", ondelete="CASCADE"), nullable=False, index=True))
    user_id: int = Field(sa_column=Column(Integer, ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True))
    enabled: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, default=True))
    notice_dismissed: bool = Field(default=False, sa_column=Column(Boolean, nullable=False, default=False))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class HubMemory(SQLModel, table=True):
    """One editable, organization-scoped learner memory."""

    __tablename__ = "hubmemory"
    __table_args__ = (
        Index("ix_hubmemory_owner_active", "org_id", "user_id", "status", "updated_at"),
    )

    id: int | None = Field(default=None, primary_key=True)
    memory_uuid: str = Field(index=True, unique=True)
    org_id: int = Field(sa_column=Column(Integer, ForeignKey("organization.id", ondelete="CASCADE"), nullable=False, index=True))
    user_id: int = Field(sa_column=Column(Integer, ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True))
    category: str = Field(sa_column=Column(String(32), nullable=False))
    content: str = Field(sa_column=Column(Text, nullable=False))
    normalized_key: str = Field(sa_column=Column(String(240), nullable=False, index=True))
    status: str = Field(default="active", sa_column=Column(String(16), nullable=False, default="active"))
    superseded_by_uuid: str | None = Field(default=None, max_length=120)
    version: int = Field(default=1, sa_column=Column(Integer, nullable=False, default=1))
    explicit: bool = Field(default=False, sa_column=Column(Boolean, nullable=False, default=False))
    extraction_model: str | None = Field(default=None, max_length=200)
    extraction_version: str = Field(default="memory-v1", max_length=40)
    created_at: datetime = Field(default_factory=datetime.utcnow, index=True)
    updated_at: datetime = Field(default_factory=datetime.utcnow, index=True)
    last_used_at: datetime | None = Field(default=None, index=True)


class HubMemorySource(SQLModel, table=True):
    """Provenance from a learner-authored Coach message to a memory."""

    __tablename__ = "hubmemorysource"
    __table_args__ = (UniqueConstraint("memory_id", "message_uuid", name="uq_hubmemorysource_message"),)

    id: int | None = Field(default=None, primary_key=True)
    memory_id: int = Field(sa_column=Column(Integer, ForeignKey("hubmemory.id", ondelete="CASCADE"), nullable=False, index=True))
    message_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("hubconversationmessage.id", ondelete="SET NULL"), nullable=True, index=True))
    message_uuid: str = Field(index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class HubMemoryDeletion(SQLModel, table=True):
    """A record that a learner deleted one fact from Coach's memory (C-4).

    It keeps no words, only a one-way key of the fact and when it was deleted, so Coach never learns that fact
    again from a message written before the delete (CH-40). Facts deleted before v0.13.0 have no record.
    """

    __tablename__ = "hubmemorydeletion"
    __table_args__ = (Index("ix_hubmemorydeletion_owner_key", "org_id", "user_id", "key_hash"),)

    id: int | None = Field(default=None, primary_key=True)
    org_id: int = Field(sa_column=Column(Integer, ForeignKey("organization.id", ondelete="CASCADE"), nullable=False, index=True))
    user_id: int = Field(sa_column=Column(Integer, ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True))
    key_hash: str = Field(sa_column=Column(String(64), nullable=False))
    deleted_from: str = Field(sa_column=Column(String(16), nullable=False))
    deleted_at: datetime = Field(default_factory=datetime.utcnow, index=True)


class HubConversationMessageMemory(SQLModel, table=True):
    """Immutable receipt of memory created by or used for a Coach message."""

    __tablename__ = "hubconversationmessagememory"
    __table_args__ = (
        UniqueConstraint("message_id", "memory_uuid", "relationship", name="uq_hubmessagememory_receipt"),
    )

    id: int | None = Field(default=None, primary_key=True)
    message_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversationmessage.id", ondelete="CASCADE"), nullable=False, index=True))
    memory_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("hubmemory.id", ondelete="SET NULL"), nullable=True, index=True))
    memory_uuid: str = Field(index=True)
    relationship: str = Field(sa_column=Column(String(16), nullable=False))
    content_snapshot: str = Field(sa_column=Column(Text, nullable=False))
    category_snapshot: str = Field(sa_column=Column(String(32), nullable=False))
    memory_version: int = Field(sa_column=Column(Integer, nullable=False))
    created_at: datetime = Field(default_factory=datetime.utcnow)


class HubEditRun(SQLModel, table=True):
    """A learner-granted, goal-scoped agent editing session.

    This record is application machinery, not a learner-facing draft or version.
    """

    __tablename__ = "hubeditrun"
    __table_args__ = (
        UniqueConstraint("started_from_action_id", name="uq_hubeditrun_started_action"),
        Index("ix_hubeditrun_owner_status", "org_id", "user_id", "status", "updated_at"),
    )

    id: int | None = Field(default=None, primary_key=True)
    run_uuid: str = Field(index=True, unique=True)
    conversation_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversation.id", ondelete="CASCADE"), nullable=False, index=True))
    org_id: int = Field(sa_column=Column(Integer, ForeignKey("organization.id", ondelete="CASCADE"), nullable=False, index=True))
    user_id: int = Field(sa_column=Column(Integer, ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True))
    goal: str = Field(sa_column=Column(Text, nullable=False))
    scope_kind: str = Field(sa_column=Column(String(32), nullable=False))
    target_uuid: str | None = Field(default=None, max_length=120, index=True)
    target_label: str = Field(max_length=240)
    route: str = Field(max_length=500)
    status: str = Field(default="active", sa_column=Column(String(24), nullable=False, index=True))
    started_from_action_id: str = Field(max_length=120)
    created_at: datetime = Field(default_factory=datetime.utcnow, index=True)
    updated_at: datetime = Field(default_factory=datetime.utcnow, index=True)
    ended_at: datetime | None = Field(default=None, index=True)


class HubEditRunEvent(SQLModel, table=True):
    """A durable, condensable domain event emitted by an editing run."""

    __tablename__ = "hubeditrunevent"
    __table_args__ = (
        UniqueConstraint("run_id", "sequence", name="uq_hubeditrunevent_sequence"),
    )

    id: int | None = Field(default=None, primary_key=True)
    event_uuid: str = Field(index=True, unique=True)
    run_id: int = Field(sa_column=Column(Integer, ForeignKey("hubeditrun.id", ondelete="CASCADE"), nullable=False, index=True))
    sequence: int = Field(index=True)
    kind: str = Field(sa_column=Column(String(40), nullable=False))
    summary: str = Field(sa_column=Column(Text, nullable=False))
    object_type: str | None = Field(default=None, max_length=40)
    object_uuid: str | None = Field(default=None, max_length=120, index=True)
    object_label: str | None = Field(default=None, max_length=240)
    transient: bool = Field(default=False, sa_column=Column(Boolean, nullable=False, default=False))
    payload: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    created_at: datetime = Field(default_factory=datetime.utcnow, index=True)


class HubEditObjectState(SQLModel, table=True):
    """Private recovery state for one native object editor in an editing run."""

    __tablename__ = "hubeditobjectstate"
    __table_args__ = (
        UniqueConstraint("run_id", "object_key", name="uq_hubeditobjectstate_run_object"),
    )

    id: int | None = Field(default=None, primary_key=True)
    run_id: int = Field(sa_column=Column(Integer, ForeignKey("hubeditrun.id", ondelete="CASCADE"), nullable=False, index=True))
    object_key: str = Field(max_length=160)
    object_type: str = Field(max_length=40)
    object_uuid: str | None = Field(default=None, max_length=120, index=True)
    status: str = Field(default="editing", sa_column=Column(String(24), nullable=False, index=True))
    current_fields: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    proposal_fields: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    revision: int = Field(default=1, sa_column=Column(Integer, nullable=False, default=1))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow, index=True)


class HubQuestion(SQLModel, table=True):
    """A question Coach asked through ``ask_learner``, and the learner's answer.

    ``keep`` names where the answer is kept (a field of the learner's goal or one of the
    organization's learner variables); ``kept`` records what happened when it was answered.
    """

    __tablename__ = "hubquestion"
    __table_args__ = (Index("ix_hubquestion_message_position", "message_id", "position"),)

    id: int | None = Field(default=None, primary_key=True)
    question_uuid: str = Field(index=True, unique=True)
    org_id: int = Field(sa_column=Column(Integer, ForeignKey("organization.id", ondelete="CASCADE"), nullable=False, index=True))
    user_id: int = Field(sa_column=Column(Integer, ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True))
    conversation_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversation.id", ondelete="CASCADE"), nullable=False, index=True))
    message_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversationmessage.id", ondelete="CASCADE"), nullable=False, index=True))
    goal_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("goal.id", ondelete="SET NULL"), nullable=True, index=True))
    position: int = 0
    kind: str = Field(sa_column=Column(String(16), nullable=False))
    prompt: str = Field(sa_column=Column(Text, nullable=False))
    options: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    settings: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    keep: dict | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    status: str = Field(default="open", sa_column=Column(String(16), nullable=False, index=True))
    answer: dict | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    kept: dict | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    answered_at: datetime | None = None




class HubGoalDraft(SQLModel, table=True):
    """A goal Coach is making with the learner in a chat (CH-60 to CH-64).

    ``kind`` is ``question`` for one of the short questions Coach asks first (its choices in
    ``document``), or ``draft`` for a whole goal shown as a draft. Nothing is made from a draft
    until the learner adds it; ``goal_id`` is then the goal it became. A changed draft points to
    the one it replaced, so Undo can put that one back.
    """

    __tablename__ = "hubgoaldraft"
    __table_args__ = (Index("ix_hubgoaldraft_conversation_created", "conversation_id", "id"),)

    id: int | None = Field(default=None, primary_key=True)
    draft_uuid: str = Field(index=True, unique=True)
    org_id: int = Field(sa_column=Column(Integer, ForeignKey("organization.id", ondelete="CASCADE"), nullable=False, index=True))
    user_id: int = Field(sa_column=Column(Integer, ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True))
    conversation_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversation.id", ondelete="CASCADE"), nullable=False, index=True))
    message_id: int = Field(sa_column=Column(Integer, ForeignKey("hubconversationmessage.id", ondelete="CASCADE"), nullable=False, index=True))
    kind: str = Field(sa_column=Column(String(16), nullable=False))
    document: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    changes: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    previous_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("hubgoaldraft.id", ondelete="SET NULL"), nullable=True))
    status: str = Field(default="open", sa_column=Column(String(16), nullable=False, index=True))
    goal_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("goal.id", ondelete="SET NULL"), nullable=True, index=True))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
