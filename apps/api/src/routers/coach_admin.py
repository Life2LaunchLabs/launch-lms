"""Platform › Coach: the coaching policy, its releases, tests, provider keys, playbooks, routines and conversation starters."""

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.coach import CoachAgent, CoachAgentCreate, CoachAgentRename, CoachAvatarSetCreate, CoachKeyCreate, CoachKeyUpdate, CoachOrder, CoachPlaybookWrite, CoachPolicyUpdate, CoachReleaseCreate, CoachTestWrite
from src.db.users import PublicUser
from src.security.auth import get_current_user
from src.security.superadmin import require_superadmin
from src.services import hub_launch
from src.services.coach import agent_store, agents, avatar_kit, avatars, keys, policy, releases, reports, scenarios
from src.services.hub_launch import Audience, HubLaunchCardsUpdate

router = APIRouter(dependencies=[Depends(require_superadmin)])


def named_agent(agent: str | None = None, db_session: Session = Depends(get_db_session)) -> CoachAgent:
    """The agent a call names with ?agent=<uuid>; the live agent when it names none (CO-9)."""
    return agent_store.agent_for(db_session, agent)


# Agents (CO-9) --------------------------------------------------------------


@router.get("/cast")
def list_demo_cast(db_session: Session = Depends(get_db_session)):
    """The demo cast (C-11): who Coach tests and the sandbox can play, with what Coach knows about each."""
    from src.services.demo.cast import cast

    return {"cast": cast(db_session)}


@router.get("/agents")
def list_coach_agents(db_session: Session = Depends(get_db_session)):
    return agents.list_agents(db_session)


@router.post("/agents")
def create_coach_agent(payload: CoachAgentCreate, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    return agents.create_agent(db_session, current_user, payload)


@router.get("/agents/{agent_uuid}")
def get_coach_agent(agent_uuid: str, db_session: Session = Depends(get_db_session)):
    return agents.agent_view(db_session, agent_uuid)


@router.patch("/agents/{agent_uuid}")
def rename_coach_agent(agent_uuid: str, payload: CoachAgentRename, db_session: Session = Depends(get_db_session)):
    return agents.rename_agent(db_session, agent_uuid, payload.name)


@router.delete("/agents/{agent_uuid}", status_code=204)
def delete_coach_agent(agent_uuid: str, db_session: Session = Depends(get_db_session)):
    agents.delete_agent(db_session, agent_uuid)


@router.post("/agents/{agent_uuid}/make-live")
def make_coach_agent_live(agent_uuid: str, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    return agents.make_live(db_session, current_user, agent_uuid)


@router.get("")
def get_coach_policy(agent: CoachAgent = Depends(named_agent), db_session: Session = Depends(get_db_session)):
    return policy.policy_view(db_session, agent)


@router.put("")
def update_coach_policy(payload: CoachPolicyUpdate, agent: CoachAgent = Depends(named_agent), current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    return policy.update_policy(db_session, current_user, payload, agent)


@router.post("/keys")
def create_coach_key(payload: CoachKeyCreate, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    return keys.create_key(db_session, current_user, payload)


@router.patch("/keys/{key_uuid}")
def update_coach_key(key_uuid: str, payload: CoachKeyUpdate, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    return keys.update_key(db_session, current_user, key_uuid, payload)


@router.delete("/keys/{key_uuid}", status_code=204)
def delete_coach_key(key_uuid: str, db_session: Session = Depends(get_db_session)):
    keys.delete_key(db_session, key_uuid)


@router.get("/keys/{key_uuid}/models")
async def list_coach_key_models(key_uuid: str, db_session: Session = Depends(get_db_session)):
    return await keys.list_models(db_session, key_uuid)


@router.post("/playbooks")
def create_coach_playbook(payload: CoachPlaybookWrite, agent: CoachAgent = Depends(named_agent), current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    return policy.save_playbook(db_session, current_user, payload, agent=agent)


@router.put("/playbooks/order")
def order_coach_playbooks(payload: CoachOrder, agent: CoachAgent = Depends(named_agent), db_session: Session = Depends(get_db_session)):
    return policy.reorder_playbooks(db_session, payload, agent)


@router.put("/playbooks/{playbook_uuid}")
def update_coach_playbook(playbook_uuid: str, payload: CoachPlaybookWrite, agent: CoachAgent = Depends(named_agent), current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    return policy.save_playbook(db_session, current_user, payload, playbook_uuid, agent)


@router.delete("/playbooks/{playbook_uuid}", status_code=204)
def delete_coach_playbook(playbook_uuid: str, agent: CoachAgent = Depends(named_agent), db_session: Session = Depends(get_db_session)):
    policy.delete_playbook(db_session, playbook_uuid, agent)


@router.get("/releases")
def list_coach_releases(agent: CoachAgent = Depends(named_agent), db_session: Session = Depends(get_db_session)):
    return releases.releases_view(db_session, agent)


@router.post("/releases")
def release_coach_draft(payload: CoachReleaseCreate, agent: CoachAgent = Depends(named_agent), current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    """Save as version (CO-9 R7)."""
    releases.release(db_session, current_user, payload.note, agent)
    return releases.releases_view(db_session, agent)


@router.post("/releases/discard-draft")
def discard_coach_draft(agent: CoachAgent = Depends(named_agent), current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    """Throw away the agent's unsaved changes."""
    releases.discard_draft(db_session, current_user, agent)
    return releases.releases_view(db_session, agent)


@router.post("/releases/{release_uuid}/roll-back")
def roll_back_coach_release(release_uuid: str, agent: CoachAgent = Depends(named_agent), current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    releases.roll_back(db_session, current_user, release_uuid, agent)
    return releases.releases_view(db_session, agent)


@router.get("/tests")
def list_coach_tests(agent: CoachAgent = Depends(named_agent), db_session: Session = Depends(get_db_session)):
    return scenarios.tests_view(db_session, agent)


@router.post("/tests")
def create_coach_test(payload: CoachTestWrite, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    return scenarios.save_test(db_session, current_user, payload)


@router.put("/tests/{test_uuid}")
def update_coach_test(test_uuid: str, payload: CoachTestWrite, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    return scenarios.save_test(db_session, current_user, payload, test_uuid)


@router.delete("/tests/{test_uuid}", status_code=204)
def delete_coach_test(test_uuid: str, db_session: Session = Depends(get_db_session)):
    scenarios.delete_test(db_session, test_uuid)


@router.post("/tests/runs")
def run_coach_tests(background: BackgroundTasks, agent: CoachAgent = Depends(named_agent), current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    """Run every test on the agent's working copy and what learners get; poll the run for results."""
    run, arguments = scenarios.begin(db_session, current_user, agent)
    background.add_task(scenarios.execute, **arguments)
    return scenarios.run_dict(run)


@router.get("/tests/runs/{run_uuid}")
def get_coach_test_run(run_uuid: str, db_session: Session = Depends(get_db_session)):
    return scenarios.get_run(db_session, run_uuid)


@router.get("/reports")
def list_coach_reports(db_session: Session = Depends(get_db_session)):
    """Coach replies learners reported, without their names."""
    return reports.reports_view(db_session)


@router.post("/reports/{report_uuid}/review")
def review_coach_report(report_uuid: str, db_session: Session = Depends(get_db_session)):
    return reports.mark_reviewed(db_session, report_uuid)


@router.get("/launch-cards")
def get_coach_launch_cards(audience: Audience = "learner", db_session: Session = Depends(get_db_session)):
    return hub_launch.launch_cards_settings(db_session, audience)


@router.put("/launch-cards")
def update_coach_launch_cards(payload: HubLaunchCardsUpdate, audience: Audience = "learner", current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    """Save one audience's cards (learner or staff), or send cards: null to restore its defaults."""
    return hub_launch.save_launch_cards(db_session, current_user, payload.cards, audience)


@router.get("/avatar-sets")
def list_coach_avatar_sets(agent: str | None = None, db_session: Session = Depends(get_db_session)):
    return avatars.list_sets(db_session, agent)


@router.post("/avatar-sets")
def create_coach_avatar_set(payload: CoachAvatarSetCreate, agent: str | None = None, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)):
    return avatars.create_set(db_session, current_user, payload.name, agent)


@router.patch("/avatar-sets/{set_uuid}")
def rename_coach_avatar_set(set_uuid: str, payload: CoachAvatarSetCreate, agent: str | None = None, db_session: Session = Depends(get_db_session)):
    return avatars.rename_set(db_session, set_uuid, payload.name, agent)


@router.put("/avatar-sets/{set_uuid}/images/{emote}")
async def upload_coach_avatar_image(set_uuid: str, emote: str, image: UploadFile = File(...), style: str = "dark", agent: str | None = None, db_session: Session = Depends(get_db_session)):
    return await avatars.upload_image(db_session, set_uuid, emote, image, style, agent)


@router.post("/avatar-sets/{set_uuid}/kit")
async def upload_coach_avatar_kit(set_uuid: str, files: list[UploadFile] = File(...), paths: list[str] = Form(default=[]), agent: str | None = None, db_session: Session = Depends(get_db_session)):
    """A whole kit at once (DEV-352): loose files, a folder (``paths`` carries each file's folder path) or a .zip."""
    if len(files) > avatar_kit.MAX_FILES:
        raise HTTPException(status_code=400, detail=f"A kit has at most {avatar_kit.MAX_FILES} files")
    named = []
    for index, file in enumerate(files):
        limit = avatar_kit.MAX_ZIP_BYTES if (file.filename or "").lower().endswith(".zip") else avatars.MAX_BYTES
        content = await file.read(limit + 1)
        if len(content) > limit:
            raise HTTPException(status_code=413, detail=f"{file.filename} is too large")
        named.append((paths[index] if index < len(paths) and paths[index] else file.filename or "", content))
    return await avatars.upload_kit(db_session, set_uuid, named, agent)


@router.delete("/avatar-sets/{set_uuid}/images/{emote}")
def remove_coach_avatar_image(set_uuid: str, emote: str, style: str = "dark", agent: str | None = None, db_session: Session = Depends(get_db_session)):
    return avatars.remove_image(db_session, set_uuid, emote, style, agent)


@router.post("/avatar-sets/{set_uuid}/turn-on")
def turn_on_coach_avatar_set(set_uuid: str, agent: str | None = None, db_session: Session = Depends(get_db_session)):
    return avatars.set_active(db_session, set_uuid, True, agent)


@router.post("/avatar-sets/{set_uuid}/turn-off")
def turn_off_coach_avatar_set(set_uuid: str, agent: str | None = None, db_session: Session = Depends(get_db_session)):
    return avatars.set_active(db_session, set_uuid, False, agent)


@router.delete("/avatar-sets/{set_uuid}", status_code=204)
def delete_coach_avatar_set(set_uuid: str, db_session: Session = Depends(get_db_session)):
    avatars.delete_set(db_session, set_uuid)
