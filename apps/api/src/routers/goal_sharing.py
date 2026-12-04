"""Who works on a goal: roles, invitations, collaborators, attachments and the activity log; plus goal lifecycle."""

from fastapi import APIRouter, Depends
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.goals import GoalFinish
from src.db.goal_sharing import (
    OrganizationPlanRoleCreate,
    OrganizationPlanRoleUpdate,
    PlanAttachmentCreate,
    PlanCollaboratorRequestCreate,
    PlanCollaboratorRequestResponse,
    PlanCollaboratorUpdate,
    PlanInvitationCreate,
    PlanInvitationResponse,
    PlanOwnershipTransfer,
    PlanRoleUpdate,
)
from src.db.users import PublicUser
from src.security.auth import get_current_user
from src.services.goals import lifecycle, shared_preview, sharing, sharing_log, sharing_roles

router = APIRouter()
DB = Depends(get_db_session)
USER = Depends(get_current_user)


# Fixed paths first, ahead of /{goal_uuid}/... ---------------------------------------------

@router.get("/invitations")
def api_my_invitations(db: Session = DB, user: PublicUser = USER):
    return sharing.list_my_invitations(db, user)


@router.get("/invitations/{invitation_uuid}/preview")
def api_invitation_preview(invitation_uuid: str, db: Session = DB, user: PublicUser = USER):
    """A plan shared with you, in full, before you accept it (PN-07)."""
    return shared_preview.for_invitation(db, user, invitation_uuid)


@router.post("/invitations/{invitation_uuid}/respond")
def api_respond_to_invitation(invitation_uuid: str, payload: PlanInvitationResponse, db: Session = DB, user: PublicUser = USER):
    return sharing.respond_to_invitation(db, user, invitation_uuid, payload.accept)


@router.get("/org-invitations")
def api_org_invitations(db: Session = DB, user: PublicUser = USER):
    return lifecycle.org_invitations(db, user)


@router.get("/org-invitations/{goal_uuid}/preview")
def api_org_invitation_preview(goal_uuid: str, db: Session = DB, user: PublicUser = USER):
    """A goal an organization handed you, in full, before you accept it (PN-07)."""
    return shared_preview.for_pending_goal(db, user, goal_uuid)


@router.post("/org-invitations/viewed")
def api_org_invitations_viewed(db: Session = DB, user: PublicUser = USER):
    return lifecycle.mark_org_invitations_viewed(db, user)


# People and roles ------------------------------------------------------------------------

@router.get("/{goal_uuid}/people")
def api_people(goal_uuid: str, db: Session = DB, user: PublicUser = USER):
    return sharing_roles.people(db, user, goal_uuid)


@router.patch("/{goal_uuid}/roles/{role_uuid}")
def api_update_role(goal_uuid: str, role_uuid: str, payload: PlanRoleUpdate, db: Session = DB, user: PublicUser = USER):
    return sharing_roles.update_role(db, user, goal_uuid, role_uuid, payload)


@router.post("/{goal_uuid}/organization-roles")
def api_create_organization_role(goal_uuid: str, payload: OrganizationPlanRoleCreate, db: Session = DB, user: PublicUser = USER):
    return sharing_roles.create_organization_role(db, user, goal_uuid, payload)


@router.patch("/{goal_uuid}/organization-roles/{role_uuid}")
def api_update_organization_role(goal_uuid: str, role_uuid: str, payload: OrganizationPlanRoleUpdate, db: Session = DB, user: PublicUser = USER):
    return sharing_roles.update_organization_role(db, user, goal_uuid, role_uuid, payload)


@router.delete("/{goal_uuid}/organization-roles/{role_uuid}")
def api_delete_organization_role(goal_uuid: str, role_uuid: str, db: Session = DB, user: PublicUser = USER):
    return sharing_roles.delete_organization_role(db, user, goal_uuid, role_uuid)


# Invitations, requests and members -----------------------------------------------------------

@router.post("/{goal_uuid}/invitations")
def api_create_invitation(goal_uuid: str, payload: PlanInvitationCreate, db: Session = DB, user: PublicUser = USER):
    return sharing.create_invitation(db, user, goal_uuid, payload)


@router.delete("/{goal_uuid}/invitations/{invitation_uuid}")
def api_revoke_invitation(goal_uuid: str, invitation_uuid: str, db: Session = DB, user: PublicUser = USER):
    return sharing.revoke_invitation(db, user, goal_uuid, invitation_uuid)


@router.get("/{goal_uuid}/collaborator-requests")
def api_collaborator_requests(goal_uuid: str, db: Session = DB, user: PublicUser = USER):
    return sharing.list_collaborator_requests(db, user, goal_uuid)


@router.post("/{goal_uuid}/collaborator-requests")
def api_create_collaborator_request(goal_uuid: str, payload: PlanCollaboratorRequestCreate, db: Session = DB, user: PublicUser = USER):
    return sharing.create_collaborator_request(db, user, goal_uuid, payload)


@router.post("/{goal_uuid}/collaborator-requests/{request_uuid}/respond")
def api_respond_collaborator_request(goal_uuid: str, request_uuid: str, payload: PlanCollaboratorRequestResponse, db: Session = DB, user: PublicUser = USER):
    return sharing.respond_to_collaborator_request(db, user, goal_uuid, request_uuid, payload.approve)


@router.patch("/{goal_uuid}/collaborators/{collaborator_uuid}")
def api_update_collaborator(goal_uuid: str, collaborator_uuid: str, payload: PlanCollaboratorUpdate, db: Session = DB, user: PublicUser = USER):
    return sharing.update_collaborator(db, user, goal_uuid, collaborator_uuid, payload)


@router.delete("/{goal_uuid}/collaborators/{collaborator_uuid}")
def api_remove_collaborator(goal_uuid: str, collaborator_uuid: str, db: Session = DB, user: PublicUser = USER):
    return sharing.remove_collaborator(db, user, goal_uuid, collaborator_uuid)


@router.post("/{goal_uuid}/leave")
def api_leave(goal_uuid: str, db: Session = DB, user: PublicUser = USER):
    return sharing.leave(db, user, goal_uuid)


@router.post("/{goal_uuid}/transfer-ownership")
def api_transfer_ownership(goal_uuid: str, payload: PlanOwnershipTransfer, db: Session = DB, user: PublicUser = USER):
    return sharing.transfer_ownership(db, user, goal_uuid, payload)


# Activity log and attachments ---------------------------------------------------------

@router.get("/{goal_uuid}/activity")
def api_activity(goal_uuid: str, db: Session = DB, user: PublicUser = USER):
    return sharing_log.list_activity(db, user, goal_uuid)


@router.get("/{goal_uuid}/attachments")
def api_attachments(goal_uuid: str, db: Session = DB, user: PublicUser = USER):
    return sharing_log.list_attachments(db, user, goal_uuid)


@router.post("/{goal_uuid}/attachments")
def api_add_attachment(goal_uuid: str, payload: PlanAttachmentCreate, db: Session = DB, user: PublicUser = USER):
    return sharing_log.add_attachment(db, user, goal_uuid, payload)


@router.delete("/{goal_uuid}/attachments/{asset_uuid}")
def api_remove_attachment(goal_uuid: str, asset_uuid: str, db: Session = DB, user: PublicUser = USER):
    return sharing_log.remove_attachment(db, user, goal_uuid, asset_uuid)


# Lifecycle -------------------------------------------------------------------------------------

@router.post("/{goal_uuid}/archive")
def api_archive(goal_uuid: str, db: Session = DB, user: PublicUser = USER):
    return lifecycle.archive(db, user, goal_uuid)


@router.post("/{goal_uuid}/finish")
def api_finish(goal_uuid: str, payload: GoalFinish | None = None, db: Session = DB, user: PublicUser = USER):
    return lifecycle.finish(db, user, goal_uuid, payload)


@router.post("/{goal_uuid}/reopen")
def api_reopen(goal_uuid: str, db: Session = DB, user: PublicUser = USER):
    return lifecycle.reopen(db, user, goal_uuid)


@router.post("/{goal_uuid}/celebrated")
def api_celebrated(goal_uuid: str, db: Session = DB, user: PublicUser = USER):
    return lifecycle.mark_celebrated(db, user, goal_uuid)


@router.delete("/{goal_uuid}")
def api_delete(goal_uuid: str, db: Session = DB, user: PublicUser = USER):
    return lifecycle.delete(db, user, goal_uuid)
