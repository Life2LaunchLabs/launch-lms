"""Coach chats kept with what they're about (CO-1, DEV-245). Tests are named after the rules they prove.

CN-21 Narrowed to Coach, All threads lists Coach rooms by context, newest first, then Unfiled chats.
CN-71 Each context has a Coach room holding many chats. Starting a new chat is one step.
CN-73 A chat can be tagged with several contexts. Tags decide which Coach rooms list it; tagging never moves it.
      Untagged is Unfiled.
CN-74 ⚠ Coach chats are private to the learner: no staff or team member reads them.
CN-75 A chat started from a plan, one of its steps, the portfolio or an organization starts out tagged with that
      context. The learner can remove the tag. A chat started from Coach's home starts Unfiled. (DEV-262; the set-up
      chat, tagged once the plan is created, is proved in test_goal_coach.)
"""

import importlib
import pkgutil
from datetime import datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

import src.db as db_models
from src.core.events.database import get_db_session
from src.db.goal_sharing import PlanCollaborator
from src.db.goals import Goal
from src.db.hub import HubConversation, HubConversationContext, HubConversationMessage
from src.db.organizations import Organization
from src.db.roles import Role
from src.db.user_organizations import UserOrganization
from src.db.usergroup_user import UserGroupUser
from src.db.usergroups import UserGroup
from src.db.users import PublicUser, User
from src.security.auth import get_current_user

for module in pkgutil.walk_packages(db_models.__path__, "src.db."):
    importlib.import_module(module.name)

ORG = 7
LEARNER, ADMIN, STAFF, TEAMMATE, OTHER_LEARNER = 11, 21, 22, 31, 12
PLAN, OTHER_PLAN = "goal_maya_portfolio", "goal_other"
# Maya's own plan has no organization; a school (another organization) issued her another; a staff member has their own.
PERSONAL_PLAN, SCHOOL_PLAN, STAFF_PERSONAL_PLAN = "goal_maya_own", "goal_maya_school", "goal_okafor_own"
SCHOOL_ORG = 8
GROUP = "usergroup_class_2027"


@pytest.fixture
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        session.add(Organization(id=ORG, org_uuid="org_lincoln", name="Lincoln High", slug="lincoln", email="o@example.org"))
        for role_id, name in ((1, "Admin"), (2, "Staff"), (4, "Learner")):
            session.add(Role(id=role_id, name=name, role_uuid=f"role_{role_id}", rights={}))
        for user_id, name in ((LEARNER, "maya"), (ADMIN, "rivera"), (STAFF, "okafor"), (TEAMMATE, "mom"), (OTHER_LEARNER, "leo")):
            session.add(User(id=user_id, username=name, first_name=name.title(), last_name="", email=f"{name}@example.org", password="x", user_uuid=f"user_{user_id}"))
        for user_id, role_id in ((LEARNER, 4), (ADMIN, 1), (STAFF, 2), (OTHER_LEARNER, 4)):
            session.add(UserOrganization(user_id=user_id, org_id=ORG, role_id=role_id, creation_date="", update_date=""))
        session.add(Goal(id=1, goal_uuid=PLAN, org_id=ORG, owner_user_id=ADMIN, subject_user_id=LEARNER, title="Senior portfolio", status="active"))
        session.add(Goal(id=2, goal_uuid=OTHER_PLAN, org_id=ORG, owner_user_id=ADMIN, subject_user_id=OTHER_LEARNER, title="Leo's plan", status="active"))
        session.add(Organization(id=SCHOOL_ORG, org_uuid="org_pcc", name="PCC", slug="pcc", email="p@example.org"))
        session.add(Goal(id=3, goal_uuid=PERSONAL_PLAN, org_id=None, owner_user_id=LEARNER, subject_user_id=LEARNER, ownership="personal", title="Get my license", status="active"))
        session.add(Goal(id=4, goal_uuid=SCHOOL_PLAN, org_id=SCHOOL_ORG, owner_user_id=ADMIN, subject_user_id=LEARNER, ownership="external", title="Dual credit", status="active"))
        session.add(Goal(id=6, goal_uuid=STAFF_PERSONAL_PLAN, org_id=None, owner_user_id=STAFF, subject_user_id=None, ownership="personal", title="Okafor's plan", status="active"))
        session.add(UserGroup(id=5, org_id=ORG, name="Class of 2027", description="", usergroup_uuid=GROUP))
        session.add(UserGroupUser(usergroup_id=5, user_id=LEARNER, org_id=ORG, creation_date="", update_date=""))
        # A team member with access to Maya's plan.
        session.add(PlanCollaborator(collaborator_uuid="collab_mom", goal_id=1, user_id=TEAMMATE, role_id=1))
        session.commit()
        yield session


@pytest.fixture
def as_user(db, monkeypatch):
    from src.routers import coach_rooms as coach_rooms_router
    from src.routers import hub as hub_router

    async def no_resources(*_args, **_kwargs):
        return []

    monkeypatch.setattr(hub_router, "list_resources", no_resources)
    monkeypatch.setattr(hub_router, "page_context", lambda *_args, **_kwargs: {"receipt": None})
    app = FastAPI()
    app.include_router(hub_router.router, prefix="/hub")
    app.include_router(coach_rooms_router.router, prefix="/hub")
    app.dependency_overrides[get_db_session] = lambda: db
    current = {"id": LEARNER}

    def user():
        row = db.get(User, current["id"])
        return PublicUser(id=row.id, user_uuid=row.user_uuid, username=row.username, first_name=row.first_name, last_name=row.last_name, email=row.email)

    app.dependency_overrides[get_current_user] = user
    client = TestClient(app)

    def switch(user_id: int) -> TestClient:
        current["id"] = user_id
        return client

    return switch


def _start(client: TestClient, words: str, contexts: list[str] | None = None) -> str:
    response = client.post(f"/hub/conversations/search?org_id={ORG}", json={"query": words, "contexts": contexts or []})
    assert response.status_code == 200, response.text
    return response.json()["conversation_uuid"]


def _age(db: Session, uuid: str, days: int) -> None:
    chat = db.exec(select(HubConversation).where(HubConversation.conversation_uuid == uuid)).one()
    chat.updated_at = datetime.utcnow() - timedelta(days=days)
    db.add(chat)
    db.commit()


# CN-71 ---------------------------------------------------------------------------------------------------------


def test_cn71_each_context_has_a_coach_room_holding_many_chats(as_user):
    learner = as_user(LEARNER)
    first = _start(learner, "Resume tips", [f"plan:{PLAN}"])
    second = _start(learner, "Interview nerves", [f"plan:{PLAN}"])

    room = learner.get(f"/hub/coach/rooms/plan:{PLAN}?org_id={ORG}").json()

    assert room["context"] == {"key": f"plan:{PLAN}", "kind": "plan", "label": "Senior portfolio", "status": "active"}
    assert [chat["conversation_uuid"] for chat in room["chats"]] == [second, first]
    assert room["chats"][0]["message_count"] == 2


def test_cn71_a_context_with_no_chats_still_has_a_room(as_user):
    room = as_user(LEARNER).get(f"/hub/coach/rooms/portfolio?org_id={ORG}")
    assert room.status_code == 200
    assert room.json() == {"context": {"key": "portfolio", "kind": "portfolio", "label": "My portfolio"}, "chats": []}


def test_cn71_starting_a_new_chat_in_a_room_is_one_step(as_user, db):
    learner = as_user(LEARNER)
    uuid = _start(learner, "What's left on this plan?", [f"plan:{PLAN}"])  # the one request that sends the first message
    tags = db.exec(select(HubConversationContext.context_key).join(HubConversation).where(HubConversation.conversation_uuid == uuid)).all()
    assert tags == [f"plan:{PLAN}"]


def test_cn71_a_learners_personal_plan_has_a_coach_room(as_user):
    # Personal plans have no organization (Verify run #1, UT-50): the room is still the learner's.
    learner = as_user(LEARNER)
    uuid = _start(learner, "Practice test questions", [f"plan:{PERSONAL_PLAN}"])
    room = learner.get(f"/hub/coach/rooms/plan:{PERSONAL_PLAN}?org_id={ORG}")
    assert room.status_code == 200, room.text
    assert room.json()["context"]["label"] == "Get my license"
    assert [chat["conversation_uuid"] for chat in room.json()["chats"]] == [uuid]


def test_cn71_a_plan_a_school_issued_has_a_coach_room(as_user):
    room = as_user(LEARNER).get(f"/hub/coach/rooms/plan:{SCHOOL_PLAN}?org_id={ORG}")
    assert room.status_code == 200, room.text
    assert room.json() == {"context": {"key": f"plan:{SCHOOL_PLAN}", "kind": "plan", "label": "Dual credit", "status": "active"}, "chats": []}


# CN-73 ---------------------------------------------------------------------------------------------------------


def test_cn73_a_chat_with_no_tags_is_unfiled(as_user):
    learner = as_user(LEARNER)
    uuid = _start(learner, "What is a FAFSA?")
    rooms = learner.get(f"/hub/coach/rooms?org_id={ORG}").json()
    assert rooms["rooms"] == []
    assert [chat["conversation_uuid"] for chat in rooms["unfiled"]] == [uuid]


def test_cn73_tags_decide_which_rooms_list_a_chat_and_never_move_it(as_user, db):
    learner = as_user(LEARNER)
    uuid = _start(learner, "Can you help me write about robotics?")
    before = db.exec(select(HubConversationMessage.message_uuid).join(HubConversation).where(HubConversation.conversation_uuid == uuid)).all()

    tagged = learner.put(f"/hub/conversations/{uuid}/contexts?org_id={ORG}", json={"contexts": ["portfolio", f"plan:{PLAN}"]})
    assert tagged.status_code == 200
    assert [item["key"] for item in tagged.json()["contexts"]] == ["portfolio", f"plan:{PLAN}"]

    for key in ("portfolio", f"plan:{PLAN}"):
        listed = learner.get(f"/hub/coach/rooms/{key}?org_id={ORG}").json()["chats"]
        assert [chat["conversation_uuid"] for chat in listed] == [uuid]
    assert learner.get(f"/hub/coach/rooms?org_id={ORG}").json()["unfiled"] == []
    # The same chat, with the same messages, in the same place: tagging only adds where it is listed.
    after = db.exec(select(HubConversationMessage.message_uuid).join(HubConversation).where(HubConversation.conversation_uuid == uuid)).all()
    assert after == before
    assert db.exec(select(HubConversation).where(HubConversation.conversation_uuid == uuid)).one().user_id == LEARNER

    untagged = learner.put(f"/hub/conversations/{uuid}/contexts?org_id={ORG}", json={"contexts": []})
    assert untagged.json()["contexts"] == []
    assert [chat["conversation_uuid"] for chat in learner.get(f"/hub/coach/rooms?org_id={ORG}").json()["unfiled"]] == [uuid]


def test_cn73_a_chat_can_only_be_tagged_with_the_learners_own_contexts(as_user):
    learner = as_user(LEARNER)
    uuid = _start(learner, "Scholarships for robotics")
    refused = learner.put(f"/hub/conversations/{uuid}/contexts?org_id={ORG}", json={"contexts": [f"plan:{OTHER_PLAN}"]})
    assert refused.status_code == 422
    options = {item["key"] for item in learner.get(f"/hub/coach/contexts?org_id={ORG}").json()}
    assert options == {f"plan:{PLAN}", f"plan:{PERSONAL_PLAN}", f"plan:{SCHOOL_PLAN}", "portfolio", f"group:{GROUP}", "org"}
    assert learner.put(f"/hub/conversations/{uuid}/contexts?org_id={ORG}", json={"contexts": [f"plan:{STAFF_PERSONAL_PLAN}"]}).status_code == 422
    assert learner.post(f"/hub/conversations/search?org_id={ORG}", json={"query": "x", "contexts": [f"plan:{OTHER_PLAN}"]}).status_code == 422


def test_cn73_a_chat_can_be_tagged_with_the_learners_personal_plan(as_user):
    learner = as_user(LEARNER)
    uuid = _start(learner, "Driving practice schedule")
    tagged = learner.put(f"/hub/conversations/{uuid}/contexts?org_id={ORG}", json={"contexts": [f"plan:{PERSONAL_PLAN}", f"plan:{SCHOOL_PLAN}"]})
    assert tagged.status_code == 200, tagged.text
    assert [item["key"] for item in tagged.json()["contexts"]] == [f"plan:{PERSONAL_PLAN}", f"plan:{SCHOOL_PLAN}"]
    rooms = learner.get(f"/hub/coach/rooms?org_id={ORG}").json()
    assert {room["context"]["key"] for room in rooms["rooms"]} == {f"plan:{PERSONAL_PLAN}", f"plan:{SCHOOL_PLAN}"}


# CN-75 ---------------------------------------------------------------------------------------------------------


def _started_from(client: TestClient, words: str, context: str | None) -> str:
    response = client.post(f"/hub/conversations/search?org_id={ORG}", json={"query": words, "started_from": context})
    assert response.status_code == 200, response.text
    return response.json()["conversation_uuid"]


def _tags(db: Session, uuid: str) -> list[str]:
    return list(db.exec(select(HubConversationContext.context_key).join(HubConversation).where(HubConversation.conversation_uuid == uuid)).all())


def test_cn75_a_chat_started_from_a_plan_or_one_of_its_steps_starts_tagged_with_the_plan(as_user, db):
    learner = as_user(LEARNER)
    # "Ask Coach" on a step of the learner's plan, issued or personal.
    for plan in (PLAN, PERSONAL_PLAN, SCHOOL_PLAN):
        uuid = _started_from(learner, "Help me with “Choose a job” in my goal", f"plan:{plan}")
        assert _tags(db, uuid) == [f"plan:{plan}"]
        room = learner.get(f"/hub/coach/rooms/plan:{plan}?org_id={ORG}").json()
        assert uuid in [chat["conversation_uuid"] for chat in room["chats"]]
    assert as_user(LEARNER).get(f"/hub/coach/rooms?org_id={ORG}").json()["unfiled"] == []


@pytest.mark.parametrize("context", ["portfolio", "org", f"group:{GROUP}"])
def test_cn75_a_chat_started_from_the_portfolio_or_an_organization_starts_tagged_with_it(as_user, db, context):
    learner = as_user(LEARNER)
    uuid = _started_from(learner, "Where do I start?", context)
    assert _tags(db, uuid) == [context]
    assert learner.get(f"/hub/conversations/{uuid}?org_id={ORG}").json()["contexts"][0]["key"] == context


def test_cn75_the_learner_can_remove_the_starting_tag(as_user, db):
    learner = as_user(LEARNER)
    uuid = _started_from(learner, "Help me with my first step", f"plan:{PLAN}")
    removed = learner.put(f"/hub/conversations/{uuid}/contexts?org_id={ORG}", json={"contexts": []})
    assert removed.status_code == 200, removed.text
    assert _tags(db, uuid) == []
    assert [chat["conversation_uuid"] for chat in learner.get(f"/hub/coach/rooms?org_id={ORG}").json()["unfiled"]] == [uuid]


def test_cn75_a_chat_started_from_coachs_home_starts_unfiled(as_user, db):
    learner = as_user(LEARNER)
    uuid = _started_from(learner, "What is a FAFSA?", None)
    assert _tags(db, uuid) == []
    rooms = learner.get(f"/hub/coach/rooms?org_id={ORG}").json()
    assert rooms["rooms"] == [] and [chat["conversation_uuid"] for chat in rooms["unfiled"]] == [uuid]


def test_cn75_a_room_chat_started_from_its_own_context_has_the_tag_once(as_user, db):
    uuid = as_user(LEARNER).post(f"/hub/conversations/search?org_id={ORG}", json={"query": "x", "contexts": ["portfolio"], "started_from": "portfolio"}).json()["conversation_uuid"]
    assert _tags(db, uuid) == ["portfolio"]


@pytest.mark.parametrize("who", [ADMIN, STAFF, TEAMMATE, OTHER_LEARNER], ids=["admin", "staff", "team-member", "other-learner"])
def test_cn75_a_starting_tag_never_files_a_chat_with_someone_elses_context(as_user, db, who):
    """CN-74 ⚠ still holds: starting "from" the learner's plan files nothing with it and opens nothing of theirs."""
    mine = _started_from(as_user(LEARNER), "I'm nervous about my license test", f"plan:{PERSONAL_PLAN}")
    intruder = as_user(who)
    for plan in (PLAN, PERSONAL_PLAN, SCHOOL_PLAN):
        started = intruder.post(f"/hub/conversations/search?org_id={ORG}", json={"query": "Show me her chats", "started_from": f"plan:{plan}"})
        if started.status_code == 200:  # members' chats still start, Unfiled; a team member outside the org can't start one
            assert _tags(db, started.json()["conversation_uuid"]) == []
        else:
            assert started.status_code == 403
        assert intruder.get(f"/hub/coach/rooms/plan:{plan}?org_id={ORG}").status_code in (403, 404)
    listed = intruder.get(f"/hub/coach/rooms?org_id={ORG}").text
    assert mine not in listed and "nervous" not in listed
    # The learner's room lists only her own chat.
    room = as_user(LEARNER).get(f"/hub/coach/rooms/plan:{PERSONAL_PLAN}?org_id={ORG}").json()
    assert [chat["conversation_uuid"] for chat in room["chats"]] == [mine]


def test_cn75_a_learner_starting_from_a_plan_that_isnt_theirs_gets_an_unfiled_chat(as_user, db):
    learner = as_user(LEARNER)
    for context in (f"plan:{OTHER_PLAN}", f"plan:{STAFF_PERSONAL_PLAN}", "group:usergroup_nope"):
        uuid = _started_from(learner, "Hello", context)
        assert _tags(db, uuid) == []


# CN-21 ---------------------------------------------------------------------------------------------------------


def test_cn21_coach_lists_rooms_by_context_newest_first_then_unfiled_chats(as_user, db):
    learner = as_user(LEARNER)
    old_plan = _start(learner, "Resume tips", [f"plan:{PLAN}"])
    portfolio = _start(learner, "About me", ["portfolio"])
    newest_plan = _start(learner, "Robotics line", [f"plan:{PLAN}"])
    group = _start(learner, "Career fair", [f"group:{GROUP}"])
    unfiled = _start(learner, "What is a FAFSA?")
    _age(db, old_plan, 10)
    _age(db, portfolio, 3)
    _age(db, newest_plan, 1)
    _age(db, group, 5)
    _age(db, unfiled, 0)

    rooms = learner.get(f"/hub/coach/rooms?org_id={ORG}").json()

    assert [room["context"]["key"] for room in rooms["rooms"]] == [f"plan:{PLAN}", "portfolio", f"group:{GROUP}"]
    assert rooms["rooms"][0]["chat_count"] == 2
    assert rooms["rooms"][0]["latest_title"] == "Robotics line"
    assert [chat["conversation_uuid"] for chat in rooms["unfiled"]] == [unfiled]


# CN-74 ⚠ -------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("who", [ADMIN, STAFF, TEAMMATE, OTHER_LEARNER], ids=["admin", "staff", "team-member", "other-learner"])
def test_cn74_no_staff_or_team_member_reads_a_learners_coach_chats(as_user, who):
    uuid = _start(as_user(LEARNER), "I'm nervous about my interview", [f"plan:{PLAN}"])
    tagged = _start(as_user(LEARNER), "Help with my portfolio", ["portfolio"])
    intruder = as_user(who)

    personal = _start(as_user(LEARNER), "My license worries", [f"plan:{PERSONAL_PLAN}"])
    intruder = as_user(who)

    # The learner's plan rooms, issued or personal: theirs is not a room anyone else has, or can tag with.
    for plan in (PLAN, PERSONAL_PLAN, SCHOOL_PLAN):
        assert intruder.get(f"/hub/coach/rooms/plan:{plan}?org_id={ORG}").status_code in (403, 404)
    assert f"plan:{PERSONAL_PLAN}" not in intruder.get(f"/hub/coach/contexts?org_id={ORG}").text
    assert intruder.get(f"/hub/conversations/{personal}?org_id={ORG}").status_code in (403, 404)
    # The chat itself, by its id.
    assert intruder.get(f"/hub/conversations/{uuid}?org_id={ORG}").status_code in (403, 404)
    # Tagging it, renaming it, deleting it.
    assert intruder.put(f"/hub/conversations/{uuid}/contexts?org_id={ORG}", json={"contexts": []}).status_code in (403, 404)
    assert intruder.patch(f"/hub/conversations/{uuid}?org_id={ORG}", json={"title": "mine"}).status_code in (403, 404)
    assert intruder.delete(f"/hub/conversations/{uuid}?org_id={ORG}").status_code in (403, 404)
    # Their own lists never include it.
    for path in ("/hub/coach/rooms", "/hub/conversations", "/hub/coach/rooms/portfolio"):
        listed = intruder.get(f"{path}?org_id={ORG}")
        assert uuid not in listed.text and tagged not in listed.text and "nervous" not in listed.text

    # And the learner's chats are untouched.
    learner = as_user(LEARNER)
    assert learner.get(f"/hub/conversations/{uuid}?org_id={ORG}").json()["contexts"][0]["key"] == f"plan:{PLAN}"
