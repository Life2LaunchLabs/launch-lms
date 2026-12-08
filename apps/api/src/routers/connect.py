"""Connect: chats, finding people by @handle, and blocking and reporting."""

from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.conversations import ChatMessageCreate, ChatReportCreate, ConnectSettingsUpdate, DirectChatOpen, ReactionToggle
from src.db.users import PublicUser
from src.security.auth import get_authenticated_user
from src.services.connect import blocking, chats, cohort, group_thread, home, inbox, linking, mentions, people, plan_thread, portfolio_talk, profile, reactions, requests, team, team_thread, topics, workspace
from src.services.connect.portfolio_talk import PortfolioChatOpen

router = APIRouter()
DB = Depends(get_db_session)
USER = Depends(get_authenticated_user)


@router.get("/chats")
async def list_chats(current_user: PublicUser = USER, db_session: Session = DB):
    return chats.list_chats(db_session, current_user)


@router.get("/counts")
async def chat_counts(current_user: PublicUser = USER, db_session: Session = DB):
    return chats.counts(db_session, current_user)


@router.post("/chats/direct")
async def open_direct_chat(payload: DirectChatOpen, current_user: PublicUser = USER, db_session: Session = DB):
    return chats.open_direct(db_session, current_user, payload)


@router.get("/chats/{conversation_uuid}")
async def get_chat(conversation_uuid: str, before: str | None = None, goal_uuid: str | None = None, step_uuid: str | None = None,
                   audience: Literal["all", "learner", "staff"] | None = None, current_user: PublicUser = USER, db_session: Session = DB):
    """A page of a chat. audience: everything, what learners read, or staff-only messages (staff only see those)."""
    return chats.get_chat(db_session, current_user, conversation_uuid, before, goal_uuid, step_uuid, audience)


@router.get("/invitations/{invitation_uuid}")
async def find_invitation(invitation_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    """The chat holding your invitation to a plan: where the link in the invitation email opens."""
    return inbox.find_invitation(db_session, current_user, invitation_uuid)


@router.get("/goals/{goal_uuid}/chat")
async def goal_chat(goal_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return workspace.goal_chat(db_session, current_user, goal_uuid)


@router.get("/portfolios/{portfolio_uuid}/chats")
async def portfolio_chats(portfolio_uuid: str, item_uuid: str | None = None, current_user: PublicUser = USER, db_session: Session = DB):
    """The owner's people who can see their portfolio, with how much each chat says about it, or about one item."""
    return portfolio_talk.portfolio_chats(db_session, current_user, portfolio_uuid, item_uuid)


@router.post("/portfolios/chat")
async def open_portfolio_chat(payload: PortfolioChatOpen, current_user: PublicUser = USER, db_session: Session = DB):
    """The chat to talk about a portfolio, or one experience or project in it."""
    return portfolio_talk.open_chat(db_session, current_user, payload)


@router.get("/portfolios/{portfolio_uuid}/request")
async def connect_request_state(portfolio_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    """What the Connect button on someone's shared portfolio does for you: ask, wait, or open your chat."""
    return requests.request_state(db_session, current_user, portfolio_uuid)


@router.post("/portfolios/{portfolio_uuid}/request")
async def ask_to_connect(portfolio_uuid: str, payload: requests.ConnectRequestCreate, current_user: PublicUser = USER, db_session: Session = DB):
    """Ask the owner of a shared portfolio to connect, with a short note. They accept or decline it in Connect."""
    return requests.ask(db_session, current_user, portfolio_uuid, payload)


def _group_plan(org_id: int, assignment_uuid: str, db_session: Session = DB) -> None:
    """A group assignment's chats follow the groups feature (every tier, unless an org's grant turns it off)."""
    from src.routers.goal_admin import _require_assignment_plan

    _require_assignment_plan(org_id, assignment_uuid, db_session)


@router.get("/orgs/{org_id}/assignments/{assignment_uuid}/chat", dependencies=[Depends(_group_plan)])
async def cohort_chat(org_id: int, assignment_uuid: str, audience: str = "staff", current_user: PublicUser = USER, db_session: Session = DB):
    """A group assignment's chat with its staff and the whole group (audience is kept for older callers). Read and post it as any chat."""
    return cohort.cohort_chat(db_session, current_user, org_id, assignment_uuid, audience)


class GroupReplies(BaseModel):
    replies: Literal["staff", "everyone", "staff_post"]


@router.get("/orgs/{org_id}/assignments/{assignment_uuid}/replies")
async def group_replies(org_id: int, assignment_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    """How learners reply in a group assignment's thread (CN-92): to staff only, to everyone, or not at all."""
    return group_thread.settings(db_session, current_user, org_id, assignment_uuid)


@router.put("/orgs/{org_id}/assignments/{assignment_uuid}/replies")
async def set_group_replies(org_id: int, assignment_uuid: str, payload: GroupReplies, current_user: PublicUser = USER, db_session: Session = DB):
    return group_thread.set_replies(db_session, current_user, org_id, assignment_uuid, payload.replies)


@router.post("/chats/{conversation_uuid}/messages")
async def send_message(conversation_uuid: str, payload: ChatMessageCreate, current_user: PublicUser = USER, db_session: Session = DB):
    scope = {"goal_uuid": payload.goal_uuid, "step_uuid": payload.step_uuid} if payload.goal_uuid else None
    return chats.send(db_session, current_user, conversation_uuid, payload.body, scope, payload.share, payload.staff_only, payload.room)


@router.post("/chats/{conversation_uuid}/messages/{message_uuid}/reactions")
async def toggle_reaction(conversation_uuid: str, message_uuid: str, payload: ReactionToggle, current_user: PublicUser = USER, db_session: Session = DB):
    return reactions.toggle(db_session, current_user, conversation_uuid, message_uuid, payload.emoji)


@router.post("/chats/{conversation_uuid}/read")
async def mark_chat_read(conversation_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return chats.mark_read(db_session, current_user, conversation_uuid)


@router.post("/chats/{conversation_uuid}/accept")
async def accept_chat(conversation_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return chats.accept(db_session, current_user, conversation_uuid)


@router.post("/chats/{conversation_uuid}/decline")
async def decline_chat(conversation_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return chats.decline(db_session, current_user, conversation_uuid)


@router.post("/chats/{conversation_uuid}/block")
async def block_chat(conversation_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return blocking.block(db_session, current_user, conversation_uuid)


@router.post("/chats/{conversation_uuid}/report")
async def report_chat(conversation_uuid: str, payload: ChatReportCreate, current_user: PublicUser = USER, db_session: Session = DB):
    return blocking.report(db_session, current_user, conversation_uuid, payload)


@router.get("/blocked")
async def list_blocked(current_user: PublicUser = USER, db_session: Session = DB):
    return blocking.list_blocked(db_session, current_user)


@router.delete("/blocked/{user_uuid}")
async def unblock(user_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return blocking.unblock(db_session, current_user, user_uuid)


@router.get("/plans")
async def taggable_plans(current_user: PublicUser = USER, db_session: Session = DB):
    """Your plans, to tag from any chat."""
    return linking.my_plans(db_session, current_user)


@router.get("/chats/{conversation_uuid}/mentionable")
async def mentionable_people(conversation_uuid: str, room: str | None = None, topic: str | None = None, current_user: PublicUser = USER, db_session: Session = DB):
    """CN-120: who you can mention in a room (and topic) of a thread: the people who read it."""
    return mentions.offered(db_session, current_user, conversation_uuid, room, topic)


@router.get("/search")
async def search_people(q: str = "", current_user: PublicUser = USER, db_session: Session = DB):
    return people.search(db_session, current_user, q)


@router.get("/people/{username}")
async def person_profile(username: str, current_user: PublicUser = USER, db_session: Session = DB):
    return profile.profile(db_session, current_user, username)


@router.get("/settings")
async def get_settings(current_user: PublicUser = USER, db_session: Session = DB):
    return people.get_settings(db_session, current_user)


@router.put("/settings")
async def update_settings(payload: ConnectSettingsUpdate, current_user: PublicUser = USER, db_session: Session = DB):
    return people.update_settings(db_session, current_user, payload.discoverable)


# Plan threads (TH-7): rooms, steps, Share to Main thread, team access to a plan and helpers on the Main thread.


class ShareToMain(BaseModel):
    confirm: bool = False


class TeamAccessSet(BaseModel):
    level: Literal["off", "view", "comment"]


class MainRequestCreate(BaseModel):
    user_uuid: str


class Decision(BaseModel):
    accept: bool


@router.get("/plans/{goal_uuid}/thread")
async def get_plan_thread(goal_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    """A plan thread's header: the rooms you read with their people, its steps (active first) and progress."""
    return plan_thread.thread(db_session, current_user, goal_uuid)


@router.get("/plans/{goal_uuid}/thread/rooms/{room}")
async def get_plan_room(goal_uuid: str, room: Literal["all", "team", "staff"], step_uuid: str | None = None, before: str | None = None,
                        current_user: PublicUser = USER, db_session: Session = DB):
    """One room's feed: messages not about a step and one item per step, or a step's messages in the room."""
    return plan_thread.room(db_session, current_user, goal_uuid, room, step_uuid, before)


@router.post("/plans/{goal_uuid}/thread/messages/{message_uuid}/share")
async def share_plan_message(goal_uuid: str, message_uuid: str, payload: ShareToMain, current_user: PublicUser = USER, db_session: Session = DB):
    """Share a My team message to the Main thread (the learner only, after confirming)."""
    return plan_thread.share_to_main(db_session, current_user, goal_uuid, message_uuid, payload.confirm)


@router.get("/plans/{goal_uuid}/team")
async def get_plan_team(goal_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return plan_thread.team_access(db_session, current_user, goal_uuid)


@router.put("/plans/{goal_uuid}/team/{user_uuid}")
async def set_plan_team(goal_uuid: str, user_uuid: str, payload: TeamAccessSet, current_user: PublicUser = USER, db_session: Session = DB):
    """Give someone on your team this plan to view or comment on, or take it away."""
    return plan_thread.set_team_access(db_session, current_user, goal_uuid, user_uuid, payload.level)


@router.post("/plans/{goal_uuid}/main-requests")
async def ask_for_main(goal_uuid: str, payload: MainRequestCreate, current_user: PublicUser = USER, db_session: Session = DB):
    return plan_thread.ask_for_main(db_session, current_user, goal_uuid, payload.user_uuid)


@router.post("/plans/{goal_uuid}/main-requests/{request_uuid}/answer")
async def answer_main_request(goal_uuid: str, request_uuid: str, payload: Decision, current_user: PublicUser = USER, db_session: Session = DB):
    return plan_thread.answer_main(db_session, current_user, goal_uuid, request_uuid, payload.accept)


@router.post("/plans/{goal_uuid}/main-requests/{request_uuid}/decide")
async def decide_main_request(goal_uuid: str, request_uuid: str, payload: Decision, current_user: PublicUser = USER, db_session: Session = DB):
    return plan_thread.decide_main(db_session, current_user, goal_uuid, request_uuid, payload.accept)


# Connect's home (TH-1)


@router.get("/home")
async def connect_home(current_user: PublicUser = USER, db_session: Session = DB):
    return home.home(db_session, current_user)


@router.get("/threads")
async def all_threads(room: Literal["main", "team", "staff"] | None = None, current_user: PublicUser = USER, db_session: Session = DB):
    return home.threads(db_session, current_user, room)


@router.get("/organizations/{org_uuid}")
async def organization_page(org_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return home.organization(db_session, current_user, org_uuid)


@router.get("/people/{username}/threads")
async def person_page(username: str, current_user: PublicUser = USER, db_session: Session = DB):
    return home.person(db_session, current_user, username)


# An organization's inbox and its topics (TH-2)


class TopicStart(BaseModel):
    body: str
    title: str | None = None


class TopicReply(BaseModel):
    body: str


@router.get("/inboxes/{conversation_uuid}")
async def get_inbox(conversation_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return topics.inbox(db_session, current_user, conversation_uuid)


@router.get("/inboxes/{conversation_uuid}/topics/{topic_uuid}")
async def get_topic(conversation_uuid: str, topic_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return topics.topic(db_session, current_user, conversation_uuid, None if topic_uuid == "earlier" else topic_uuid)


@router.post("/inboxes/{conversation_uuid}/topics")
async def start_topic(conversation_uuid: str, payload: TopicStart, current_user: PublicUser = USER, db_session: Session = DB):
    return topics.start(db_session, current_user, conversation_uuid, payload.body, payload.title)


@router.post("/inboxes/{conversation_uuid}/topics/{topic_uuid}/messages")
async def reply_in_topic(conversation_uuid: str, topic_uuid: str, payload: TopicReply, current_user: PublicUser = USER, db_session: Session = DB):
    return topics.reply(db_session, current_user, conversation_uuid, topic_uuid, payload.body)


# Your team (TH-3)


class TeamInvite(BaseModel):
    handle: str = Field(min_length=1, max_length=320)


class TeamAnswer(BaseModel):
    accept: bool


class TeamPortfolio(BaseModel):
    see: bool
    comment: bool = False


class TeamPlan(BaseModel):
    level: Literal["off", "view", "comment"]


class TeamTopicStart(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    member_uuids: list[str]


class TeamMessage(BaseModel):
    body: str = Field(min_length=1, max_length=10000)
    topic_uuid: str | None = None


@router.get("/team")
async def your_team(current_user: PublicUser = USER, db_session: Session = DB):
    return team.overview(db_session, current_user)


@router.post("/team/invitations")
async def invite_to_team(payload: TeamInvite, current_user: PublicUser = USER, db_session: Session = DB):
    return team.invite(db_session, current_user, payload.handle)


@router.post("/team/invitations/{learner_uuid}/answer")
async def answer_team_invitation(learner_uuid: str, payload: TeamAnswer, current_user: PublicUser = USER, db_session: Session = DB):
    return team.answer(db_session, current_user, learner_uuid, payload.accept)


@router.post("/team/members/{user_uuid}/resend")
async def resend_team_invitation(user_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return team.resend(db_session, current_user, user_uuid)


@router.delete("/team/members/{user_uuid}")
async def remove_from_team(user_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return team.remove(db_session, current_user, user_uuid)


@router.get("/team/members/{user_uuid}/access")
async def team_member_access(user_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return team.access(db_session, current_user, user_uuid)


@router.put("/team/members/{user_uuid}/portfolio")
async def set_team_portfolio(user_uuid: str, payload: TeamPortfolio, current_user: PublicUser = USER, db_session: Session = DB):
    return team.set_portfolio(db_session, current_user, user_uuid, payload.see, payload.comment)


@router.put("/team/members/{user_uuid}/plans/{goal_uuid}")
async def set_team_plan(user_uuid: str, goal_uuid: str, payload: TeamPlan, current_user: PublicUser = USER, db_session: Session = DB):
    return team.set_plan(db_session, current_user, user_uuid, goal_uuid, payload.level)


@router.post("/team/with/{user_uuid}")
async def team_topic_with(user_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return team_thread.with_member(db_session, current_user, user_uuid)


@router.get("/team/threads/{conversation_uuid}")
async def team_thread_view(conversation_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return team_thread.thread(db_session, current_user, conversation_uuid)


@router.get("/team/threads/{conversation_uuid}/topics/{topic_uuid}")
async def team_topic_view(conversation_uuid: str, topic_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return team_thread.topic(db_session, current_user, conversation_uuid, topic_uuid)


@router.post("/team/threads/{conversation_uuid}/topics")
async def start_team_topic(conversation_uuid: str, payload: TeamTopicStart, current_user: PublicUser = USER, db_session: Session = DB):
    return team_thread.start_topic(db_session, current_user, conversation_uuid, payload.title, payload.member_uuids)


@router.post("/team/threads/{conversation_uuid}/messages")
async def post_to_team(conversation_uuid: str, payload: TeamMessage, current_user: PublicUser = USER, db_session: Session = DB):
    return team_thread.post(db_session, current_user, conversation_uuid, payload.body, payload.topic_uuid)
