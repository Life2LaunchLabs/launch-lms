"""CO-2 (DEV-302): Coach's face, uploaded avatar sets, the face Coach picks per reply, and first-time tips.

Tests are named after the rules they prove (CH-50, CH-51, CH-52, CH-24) and DEV-352 (the acorn, styles, the kit upload).
"""

import io

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from src.core.events.database import get_db_session
from src.db.coach import CoachAgent, CoachAvatarSet, CoachEmbedding, CoachPlaybook, CoachPolicy, CoachProviderKey, CoachRelease
from src.db.organizations import Organization
from src.db.user_organizations import UserOrganization
from src.db.users import PublicUser, User, UserReadPublic
from src.services.coach import avatars
from src.services.coach.emotes import REPLY_EMOTES, split_reply_emote
from src.services.users import coach_tips

NOW = "2026-12-04T00:00:00"
PLATFORM_ADMIN, LEARNER, OTHER = 1, 2, 3
FULL = {emote: f"/content/orgs/org_1/coach_avatars/{emote}.png" for emote in avatars.REQUIRED_EMOTES}


@pytest.fixture
def db(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)  # uploads land under ./content in the test's own folder
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine, tables=[
        Organization.__table__, User.__table__, UserOrganization.__table__, CoachAvatarSet.__table__, CoachRelease.__table__, CoachAgent.__table__,
        CoachPolicy.__table__, CoachPlaybook.__table__, CoachProviderKey.__table__, CoachEmbedding.__table__,
    ])
    session = Session(engine)
    session.add(Organization(id=1, org_uuid="org_1", name="Platform", slug="platform", email="p@example.com", creation_date=NOW, update_date=NOW))
    session.add_all([
        User(id=PLATFORM_ADMIN, user_uuid="user_1", username="root", email="r@example.com", first_name="R", last_name="A", is_superadmin=True, creation_date=NOW, update_date=NOW),
        User(id=LEARNER, user_uuid="user_2", username="lee", email="l@example.com", first_name="Lee", last_name="A", creation_date=NOW, update_date=NOW),
        User(id=OTHER, user_uuid="user_3", username="sam", email="s@example.com", first_name="Sam", last_name="O", creation_date=NOW, update_date=NOW),
    ])
    session.commit()
    yield session
    session.close()


def _user(user_id: int) -> PublicUser:
    return PublicUser(id=user_id, user_uuid=f"user_{user_id}", username=f"u{user_id}", email=f"u{user_id}@example.com", first_name="U", last_name=str(user_id), is_superadmin=user_id == PLATFORM_ADMIN)


def _set(db: Session, images: dict, active: bool = False) -> str:
    row = CoachAvatarSet(set_uuid="avatarset_x", name="Winter", images=images, active=active)
    db.add(row)
    db.commit()
    return row.set_uuid


def _app(db: Session, as_user: int | None):
    from src.routers import coach_admin, instance
    from src.security.superadmin import _get_current_user_lazy

    app = FastAPI()
    app.include_router(coach_admin.router, prefix="/superadmin/coach")
    app.include_router(instance.router, prefix="/instance")
    app.dependency_overrides[get_db_session] = lambda: db
    if as_user is not None:
        app.dependency_overrides[_get_current_user_lazy] = lambda: _user(as_user)
    return TestClient(app)


def _png(size: int = 256, height: int | None = None) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGBA", (size, height or size), (0, 0, 0, 0)).save(buffer, format="PNG")
    return buffer.getvalue()


def test_CH50_coach_shows_the_default_pack_until_a_set_is_turned_on_and_again_once_it_is_off(db):
    with _app(db, None) as client:
        assert client.get("/instance/coach-face").json() == {"set": None}
        set_uuid = _set(db, FULL)
        assert client.get("/instance/coach-face").json() == {"set": None}  # uploaded but not on
        avatars.set_active(db, set_uuid, True)
        assert client.get("/instance/coach-face").json()["set"]["images"] == FULL
        avatars.set_active(db, set_uuid, False)
        assert client.get("/instance/coach-face").json() == {"set": None}


def test_CH51_a_set_turns_on_only_with_every_required_emote(db):
    missing_oops = {key: value for key, value in FULL.items() if key != "oops"}
    set_uuid = _set(db, missing_oops)
    with pytest.raises(HTTPException) as refused:
        avatars.set_active(db, set_uuid, True)
    assert refused.value.status_code == 409 and refused.value.detail["missing"] == ["oops"]
    assert avatars.active_set(db) is None


def test_CH51_optional_emotes_may_be_left_out_and_only_one_set_is_on(db):
    first = _set(db, FULL)
    second = CoachAvatarSet(set_uuid="avatarset_y", name="Spring", images=FULL)
    db.add(second)
    db.commit()
    avatars.set_active(db, first, True)
    view = avatars.set_active(db, "avatarset_y", True)
    assert view["active"] and view["missing_required"] == []
    assert db.get(CoachAvatarSet, 1).active is False
    assert set(avatars.active_set(db)["images"]) == set(avatars.REQUIRED_EMOTES)


def test_CH51_removing_a_required_image_turns_the_set_off_and_brings_back_the_default_pack(db):
    set_uuid = _set(db, FULL, active=True)
    view = avatars.remove_image(db, set_uuid, "talk")
    assert view["active"] is False and view["missing_required"] == ["talk"]
    assert avatars.active_set(db) is None


def test_CH51_a_set_that_lost_a_required_image_is_never_served_even_if_marked_on(db):
    _set(db, {key: value for key, value in FULL.items() if key != "idle"}, active=True)
    assert avatars.active_set(db) is None


@pytest.mark.asyncio
async def test_CH51_uploads_must_be_square_images_of_at_least_240px(db):
    from starlette.datastructures import Headers, UploadFile

    set_uuid = _set(db, {})

    def upload(content: bytes, name: str = "idle.png"):
        return UploadFile(file=io.BytesIO(content), filename=name, headers=Headers({"content-type": "image/png"}))

    with pytest.raises(HTTPException) as small:
        await avatars.upload_image(db, set_uuid, "idle", upload(_png(120)))
    assert small.value.status_code == 400
    with pytest.raises(HTTPException) as wide:
        await avatars.upload_image(db, set_uuid, "idle", upload(_png(300, 240)))
    assert wide.value.status_code == 400
    with pytest.raises(HTTPException) as unknown:
        await avatars.upload_image(db, set_uuid, "grumpy", upload(_png()))
    assert unknown.value.status_code == 400
    view = await avatars.upload_image(db, set_uuid, "idle", upload(_png()))
    assert view["images"]["idle"].startswith("/content/orgs/org_1/coach_avatars/avatarset_x_dark_idle_")


def test_safety_only_platform_admins_manage_avatar_sets(db):
    set_uuid = _set(db, FULL)
    for who in (LEARNER, OTHER):
        with _app(db, who) as client:
            assert client.get("/superadmin/coach/avatar-sets").status_code == 403
            assert client.post("/superadmin/coach/avatar-sets", json={"name": "Mine"}).status_code == 403
            assert client.post(f"/superadmin/coach/avatar-sets/{set_uuid}/turn-on").status_code == 403
            assert client.delete(f"/superadmin/coach/avatar-sets/{set_uuid}/images/idle").status_code == 403
    assert db.get(CoachAvatarSet, 1).active is False and db.get(CoachAvatarSet, 1).images == FULL
    with _app(db, PLATFORM_ADMIN) as client:
        assert client.post(f"/superadmin/coach/avatar-sets/{set_uuid}/turn-on").json()["active"] is True


def test_CH52_coach_picks_one_face_per_reply_and_the_tag_never_shows(db):
    assert split_reply_emote("[face:curious] What are you into?") == ("What are you into?", "curious")
    assert split_reply_emote("  [Face: CHEER]\nNice work!") == ("Nice work!", "cheer")
    assert split_reply_emote("No tag here.") == ("No tag here.", None)


def test_CH52_the_app_keeps_thinking_oops_proud_and_hello_for_itself(db):
    for app_only in ("thinking", "oops", "proud", "hello"):
        assert app_only not in REPLY_EMOTES
        assert split_reply_emote(f"[face:{app_only}] Hi") == ("Hi", None)


@pytest.mark.asyncio
async def test_CH52_the_advisor_returns_the_face_with_the_tag_taken_off(monkeypatch):
    from types import SimpleNamespace

    from src.services import hub_advisor
    from src.services.hub_advisor import AdvisorMessage, AdvisorResult, ask_hub_advisor

    class Provider:
        prompt = ""

        async def respond(self, messages, safety_identifier):
            Provider.prompt = messages[-1].content
            return AdvisorResult(text="[face:cheer] You did it!", model="fake")

    monkeypatch.setattr(hub_advisor, "require_org_membership", lambda *args: None)
    monkeypatch.setattr(hub_advisor, "check_rate_limit", lambda *args: (True, 0, 0))
    monkeypatch.setattr(hub_advisor, "coach_runtime", lambda db: SimpleNamespace(can=lambda ability: False))
    monkeypatch.setattr("src.services.coach.learner.ground_learner_context", lambda messages, *args: messages)
    monkeypatch.setattr("src.services.coach.career_facts.career_card_notes", lambda *args: "")
    request = SimpleNamespace(headers={}, client=SimpleNamespace(host="127.0.0.1"))
    result = await ask_hub_advisor(request, 1, 2, [AdvisorMessage(role="user", content="I finished my resume")], object(), Provider())  # type: ignore[arg-type]
    assert result.text == "You did it!" and result.emote == "cheer"
    assert "[face:" in Provider.prompt


def test_CH24_a_dismissed_tip_does_not_come_back(db):
    assert coach_tips.get_mine(db, _user(LEARNER)) == {"dismissed": []}
    coach_tips.dismiss(db, _user(LEARNER), "goal.next_step")
    coach_tips.dismiss(db, _user(LEARNER), "goal.next_step")
    assert coach_tips.get_mine(db, _user(LEARNER)) == {"dismissed": ["goal.next_step"]}
    # A fresh read of the account, as on another device, still has it.
    db.expire_all()
    assert coach_tips.get_mine(db, _user(LEARNER)) == {"dismissed": ["goal.next_step"]}
    # Someone else's tips are their own.
    assert coach_tips.get_mine(db, _user(OTHER)) == {"dismissed": []}


def test_CH24_tip_keys_are_checked_and_stay_private(db):
    with pytest.raises(HTTPException):
        coach_tips.dismiss(db, _user(LEARNER), "../../etc")
    coach_tips.dismiss(db, _user(LEARNER), "portfolio.intro")
    user = db.get(User, LEARNER)
    assert "coach_tips" not in (UserReadPublic.model_validate(user).details or {})


# DEV-352: two styles per set, and the designer's kit uploads as it is.

def _kit_zip(names: list[str], size: int = 512) -> bytes:
    import zipfile

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name in names:
            archive.writestr(name, _png(size))
    return buffer.getvalue()


KIT = [f"coach-acorn/{style}/{emote}.png" for style in ("light", "dark") for emote in avatars.EMOTES]


def test_DEV352_kit_files_are_matched_by_the_emote_and_style_in_their_path():
    from src.services.coach.avatar_kit import match_kit_file

    assert match_kit_file("coach-acorn/light/idle.png") == ("light", "idle")
    assert match_kit_file("dark/thinking.png") == ("dark", "thinking")
    assert match_kit_file("Emote=cheer, Style=Light.png") == ("light", "cheer")
    assert match_kit_file("Neutral-light.png") == ("light", "idle")  # the designer's face names work too
    assert match_kit_file("oops.png") == ("dark", "oops")  # no style named: the dark side, as sets were before
    assert match_kit_file("light/readme.png") is None


def test_DEV352_uploading_the_16_file_kit_works_without_renaming_or_resizing(db):
    set_uuid = _set(db, {})
    with _app(db, PLATFORM_ADMIN) as client:
        response = client.post(f"/superadmin/coach/avatar-sets/{set_uuid}/kit", files=[("files", ("coach-acorn.zip", _kit_zip(KIT + ["coach-acorn/notes.txt"]), "application/zip"))])
    assert response.status_code == 200, response.text
    view = response.json()
    assert len(view["added"]) == 16 and [skip["file"] for skip in view["skipped"]] == ["coach-acorn/notes.txt"]
    assert set(view["sides"]["light"]) == set(view["sides"]["dark"]) == set(avatars.EMOTES)
    assert view["missing"] == {"dark": [], "light": []}
    assert view["sides"]["light"]["idle"] != view["sides"]["dark"]["idle"]


def test_DEV352_a_folder_of_loose_kit_files_uploads_by_their_folder_paths(db):
    set_uuid = _set(db, {})
    files = [("files", ("idle.png", _png(), "image/png")), ("files", ("idle.png", _png(), "image/png")), ("files", ("hello.png", _png(100), "image/png"))]
    with _app(db, PLATFORM_ADMIN) as client:
        view = client.post(f"/superadmin/coach/avatar-sets/{set_uuid}/kit", files=files,
                           data={"paths": ["kit/light/idle.png", "kit/dark/idle.png", "kit/light/hello.png"]}).json()
    assert sorted(view["added"]) == ["dark/idle", "light/idle"]
    assert view["skipped"] == [{"file": "kit/light/hello.png", "reason": f"Images must be at least {avatars.MIN_SIZE} px"}]


def test_DEV352_a_set_turns_on_with_either_style_complete_and_serves_both(db):
    light_only = {f"light/{emote}": f"/u/light-{emote}.png" for emote in avatars.REQUIRED_EMOTES}
    set_uuid = _set(db, light_only)
    view = avatars.set_active(db, set_uuid, True)
    assert view["missing_required"] == [] and view["missing"]["dark"] == list(avatars.REQUIRED_EMOTES)
    served = avatars.active_set(db)
    assert served["sides"]["light"]["idle"] == "/u/light-idle.png" and served["sides"]["dark"] == {}


def test_DEV352_images_saved_before_styles_are_the_dark_side_and_a_new_dark_image_replaces_them(db):
    set_uuid = _set(db, FULL)
    assert avatars.list_sets(db)["sets"][0]["sides"]["dark"] == FULL
    view = avatars.remove_image(db, set_uuid, "talk", "light")  # nothing on the light side: the dark side stays
    assert view["sides"]["dark"] == FULL
    view = avatars.remove_image(db, set_uuid, "talk", "dark")
    assert "talk" not in view["sides"]["dark"] and "talk" not in db.get(CoachAvatarSet, 1).images


def test_safety_only_platform_admins_upload_a_kit(db):
    set_uuid = _set(db, {})
    for who in (LEARNER, OTHER):
        with _app(db, who) as client:
            response = client.post(f"/superadmin/coach/avatar-sets/{set_uuid}/kit", files=[("files", ("kit.zip", _kit_zip(KIT), "application/zip"))])
            assert response.status_code == 403
    assert db.get(CoachAvatarSet, 1).images == {}
