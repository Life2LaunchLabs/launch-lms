import logging
from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from config.config import get_launchlms_config
from fastapi import HTTPException, Request, UploadFile, status
from sqlmodel import Session, select
from src.db.organizations import Organization, OrganizationRead
from src.db.organization_invitations import OrganizationInvitation
from src.db.roles import Role, RoleRead
from src.db.user_organizations import UserOrganization
from src.db.users import (
    AnonymousUser,
    InternalUser,
    PublicUser,
    User,
    UserCreate,
    UserRead,
    UserReadPublic,
    UserRoleWithOrg,
    UserSession,
    UserUpdate,
    UserUpdatePassword,
)
from src.security.access.access import require_capacity
from src.security.rbac.rbac import (
    authorization_verify_based_on_roles_and_authorship,
    authorization_verify_if_user_is_anon,
)
from src.security.security import security_hash_password, security_verify_password
from src.services.dev.dev import isDevModeEnabled
from src.services.epp.records import freeze_exits
from src.services.orgs.invites import get_invite_code, redeem_join_link
from src.services.orgs import owner as owner_orgs, staff_setup
from src.services.orgs.invitation_security import validate_invitation_acceptance
from src.services.security.password_validation import validate_password_complexity
from src.services.users.avatars import (
    upload_avatar,
    upload_profile_cover,
    upload_profile_featured_image,
)
from src.services.users.files import delete_user_and_files
from src.services.users.emails import (
    send_account_creation_email,
)
from src.services.users.usergroups import add_users_to_usergroup
from src.services.users.account_emails import find_user
from src.services.user_tests import invitees as test_invitees

logger = logging.getLogger(__name__)


async def create_user(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    user_object: UserCreate,
    org_id: int,
    is_oauth: bool = False,
    signup_provider: str = "email",
    send_verification: bool = True,
    membership_role_id: int = 4,
    reserved_invitation_id: int | None = None,
):
    # Validate password complexity (skip for OAuth users who have empty passwords)
    if user_object.password and not is_oauth:
        validation_result = validate_password_complexity(user_object.password)
        if not validation_result.is_valid:
            raise HTTPException(
                status_code=400,
                detail={
                    "code": "WEAK_PASSWORD",
                    "message": "Password does not meet security requirements",
                    "errors": validation_result.errors,
                    "requirements": validation_result.requirements,
                },
            )

    user = User.model_validate(user_object)
    test_invitees.guard(user.email)  # an account on the test domain is always a run's persona (DEV-103)

    # RBAC check
    await rbac_check(request, current_user, "create", "user_x", db_session)

    # Complete the user object
    user.user_uuid = f"user_{uuid4()}"
    user.password = security_hash_password(user_object.password) if user_object.password else ""

    dev_mode = isDevModeEnabled()
    email_verification_required = get_launchlms_config().general_config.email_verification_required or dev_mode

    if is_oauth or not email_verification_required:
        user.email_verified = True
        user.email_verified_at = datetime.now(timezone.utc).isoformat()
        user.signup_method = signup_provider if is_oauth else "email"
    else:
        user.email_verified = False
        user.email_verified_at = None
        user.signup_method = "email"

    user.creation_date = str(datetime.now())
    user.update_date = str(datetime.now())

    # Verifications

    # Check if Organization exists
    statement = select(Organization).where(Organization.id == org_id)
    result = db_session.exec(statement)

    if not result.first():
        raise HTTPException(
            status_code=400,
            detail="Organization does not exist",
        )

    # Invitations already hold their seat.
    if reserved_invitation_id is None:
        require_capacity("learners", org_id, db_session)

    # Username
    statement = select(User).where(User.username == user.username)
    result = db_session.exec(statement)

    if result.first():
        raise HTTPException(
            status_code=400,
            detail="Username already exists",
        )

    # Email
    if find_user(db_session, user.email):  # main or spare email on any account (DEV-197)
        raise HTTPException(
            status_code=400,
            detail="Email already exists",
        )

    # Exclude unset values; strip protected fields to prevent privilege escalation
    _PROTECTED_FIELDS = {"is_superadmin", "id", "user_uuid"}
    user_data = user.model_dump(exclude_unset=True)
    for key, value in user_data.items():
        if key not in _PROTECTED_FIELDS:
            setattr(user, key, value)

    # Add user to database
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    # Before it joins any org, so the cohort seal sees a persona from its first membership.
    test_invitees.adopt(db_session, user)

    # Link user and organization
    user_organization = UserOrganization(
        user_id=user.id if user.id else 0,
        org_id=int(org_id),
        role_id=membership_role_id,
        creation_date=str(datetime.now()),
        update_date=str(datetime.now()),
    )

    if reserved_invitation_id is not None:
        invitation = db_session.get(OrganizationInvitation, reserved_invitation_id)
        if not invitation or invitation.status != "pending":
            raise HTTPException(status_code=409, detail="Invitation is no longer available")
        invitation.status = "accepted"
        invitation.target_user_id = user.id
        invitation.accepted_at = datetime.utcnow()
        invitation.updated_at = datetime.utcnow()
        db_session.add(invitation)
        from src.services.messages import resolve_action_by_dedupe

        resolve_action_by_dedupe(
            db_session,
            f"organization_invitation:{invitation.invitation_uuid}",
            accepted=True,
        )

    db_session.add(user_organization)
    owner_orgs.ensure_owner_membership(db_session, int(user.id or 0))  # an invited account belongs to Life2Launch too
    db_session.commit()

    user_read = UserRead.model_validate(user)

    # Send verification email for non-OAuth users, account creation email for OAuth users
    if is_oauth:
        try:
            send_account_creation_email(
                user=user_read,
                email=user_read.email,
            )
        except Exception:
            logger.exception(
                "Failed to send account creation email to %s", user_read.email
            )
    elif email_verification_required and send_verification and not dev_mode:
        # Import here to avoid circular imports
        from src.services.users.email_verification import send_verification_email
        try:
            await send_verification_email(request, db_session, user, org_id)
        except Exception:
            # Don't fail user creation if email fails
            logger.exception(
                "Failed to send verification email to %s", user_read.email
            )

    from src.services.messages import create_welcome_message_safely

    create_welcome_message_safely(db_session, int(user.id or 0))

    return user_read


async def create_user_with_invite(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    user_object: UserCreate,
    org_id: int,
    invite_code: str,
):

    # Check if invite code exists
    inviteCode = await get_invite_code(
        request, org_id, invite_code, current_user, db_session
    )

    if not inviteCode:
        raise HTTPException(
            status_code=400,
            detail="Invite code is incorrect",
        )

    normalized_email = str(user_object.email).strip().casefold()
    invitation = db_session.exec(
        select(OrganizationInvitation).where(
            OrganizationInvitation.org_id == org_id,
            OrganizationInvitation.email_normalized == normalized_email,
            OrganizationInvitation.invite_code_uuid == inviteCode.get("invite_code_uuid"),
            OrganizationInvitation.status == "pending",
            OrganizationInvitation.expires_at > datetime.utcnow(),
        )
    ).first()

    if invitation is None:
        # Reserve one redemption before account/membership creation; create_user's
        # transaction commits both together and a failed request rolls both back.
        redeem_join_link(db_session, inviteCode["invite_code_uuid"], str(user_object.email))

    user = await create_user(
        request,
        db_session,
        current_user,
        user_object,
        org_id,
        signup_provider="invite",
        membership_role_id=invitation.role_id if invitation else 4,
        reserved_invitation_id=invitation.id if invitation else None,
    )

    # Check if invite code contains UserGroup
    usergroup_id = invitation.usergroup_id if invitation else inviteCode.get("usergroup_id")
    if usergroup_id:
        # Add user to UserGroup
        await add_users_to_usergroup(
            request,
            db_session,
            InternalUser(id=0),
            int(usergroup_id),
            str(user.id),
        )

    return user


async def create_user_with_organization_invitation(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    user_object: UserCreate,
    org_id: int,
    invitation_token: str,
):
    """Create an account by consuming a recipient-specific invitation."""
    invitation = db_session.exec(
        select(OrganizationInvitation).where(
            OrganizationInvitation.org_id == org_id,
            OrganizationInvitation.invitation_uuid == invitation_token,
            OrganizationInvitation.email_normalized == str(user_object.email).strip().casefold(),
            OrganizationInvitation.status == "pending",
            OrganizationInvitation.expires_at > datetime.utcnow(),
        )
    ).first()
    if not invitation:
        raise HTTPException(
            status_code=403,
            detail="This invitation is invalid, expired, or belongs to another email address",
        )
    validate_invitation_acceptance(invitation, db_session)

    user = await create_user(request, db_session, current_user, user_object, org_id, signup_provider="invite",
                             membership_role_id=invitation.role_id, reserved_invitation_id=invitation.id)

    await staff_setup.accepted(db_session, invitation, int(user.id), request)

    from src.services.canvas.roster import is_class_list, settle_for_member  # class list invitations (DEV-193)
    if invitation.usergroup_id and not is_class_list(invitation):
        await add_users_to_usergroup(request, db_session, InternalUser(id=0), int(invitation.usergroup_id), str(user.id))
    settle_for_member(db_session, org_id, user, invitation)

    return user


async def create_user_without_org(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    user_object: UserCreate,
    is_oauth: bool = False,
    signup_provider: str = "email",
):
    # Validate password complexity (skip for OAuth users who have empty passwords)
    if user_object.password and not is_oauth:
        validation_result = validate_password_complexity(user_object.password)
        if not validation_result.is_valid:
            raise HTTPException(
                status_code=400,
                detail={
                    "code": "WEAK_PASSWORD",
                    "message": "Password does not meet security requirements",
                    "errors": validation_result.errors,
                    "requirements": validation_result.requirements,
                },
            )

    user = User.model_validate(user_object)
    test_invitees.guard(user.email)  # an account on the test domain is always a run's persona (DEV-103)

    # RBAC check
    await rbac_check(request, current_user, "create", "user_x", db_session)

    # Complete the user object
    user.user_uuid = f"user_{uuid4()}"
    user.password = security_hash_password(user_object.password) if user_object.password else ""

    dev_mode = isDevModeEnabled()
    email_verification_required = get_launchlms_config().general_config.email_verification_required or dev_mode

    if is_oauth or not email_verification_required:
        user.email_verified = True
        user.email_verified_at = datetime.now(timezone.utc).isoformat()
        user.signup_method = signup_provider if is_oauth else "email"
    else:
        user.email_verified = False
        user.email_verified_at = None
        user.signup_method = "email"

    user.creation_date = str(datetime.now())
    user.update_date = str(datetime.now())

    # Verifications

    # Username
    statement = select(User).where(User.username == user.username)
    result = db_session.exec(statement)

    if result.first():
        raise HTTPException(
            status_code=400,
            detail="Username already exists",
        )

    # Email
    if find_user(db_session, user.email):  # main or spare email on any account (DEV-197)
        raise HTTPException(
            status_code=400,
            detail="Email already exists",
        )

    # Exclude unset values; strip protected fields to prevent privilege escalation
    _PROTECTED_FIELDS = {"is_superadmin", "id", "user_uuid"}
    user_data = user.model_dump(exclude_unset=True)
    for key, value in user_data.items():
        if key not in _PROTECTED_FIELDS:
            setattr(user, key, value)

    # Add user to database
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    # Before it joins any org, so the cohort seal sees a persona from its first membership.
    test_invitees.adopt(db_session, user)

    user_read = UserRead.model_validate(user)

    if is_oauth or not email_verification_required:
        try:
            send_account_creation_email(
                user=user_read,
                email=user_read.email,
            )
        except Exception:
            logger.exception(
                "Failed to send account creation email to %s", user_read.email
            )
    else:
        from src.services.users.email_verification import send_verification_email
        if not dev_mode:
            try:
                await send_verification_email(request, db_session, user, org_id=None)
            except Exception:
                # Don't fail user creation if email fails
                logger.exception(
                    "Failed to send verification email to %s", user_read.email
                )

    from src.services.messages import create_welcome_message_safely

    create_welcome_message_safely(db_session, int(user.id or 0))

    return user_read


async def update_user(
    request: Request,
    db_session: Session,
    user_id: int,
    current_user: PublicUser | AnonymousUser,
    user_object: UserUpdate,
):
    # Get user
    statement = select(User).where(User.id == user_id)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=400,
            detail="User does not exist",
        )

    # RBAC check
    await rbac_check(request, current_user, "update", user.user_uuid, db_session)

    # Verifications

    # Username
    statement = select(User).where(User.username == user_object.username)
    username_user = db_session.exec(statement).first()

    if username_user:
        isSameUser = username_user.id == current_user.id
        if not isSameUser:
            raise HTTPException(
                status_code=400,
                detail="Username already exists",
            )

    # Email
    email_user = find_user(db_session, user_object.email)

    if email_user:
        isSameUser = email_user.id == current_user.id
        if not isSameUser:
            raise HTTPException(
                status_code=400,
                detail="Email already exists",
            )

    # Update user; strip protected fields to prevent privilege escalation
    _PROTECTED_FIELDS = {"is_superadmin", "id", "user_uuid"}
    user_data = user_object.model_dump(exclude_unset=True)
    if email_user is not None and email_user.id == user.id and str(user_object.email).strip().lower() != str(user.email).strip().lower():
        from src.services.users import account_emails  # one of their spares: swap it in as main (DEV-197)

        account_emails.make_main(db_session, user, str(user_object.email))
        user_data.pop("email", None)
    if isinstance(user_data.get("details"), dict):
        # The phone and Google sign-in state are set in Settings, planning worries in the pathway profiler (PN-81),
        # never through a profile save (PF-3).
        from src.services.pathway_profiler import WORRIES_KEY
        from src.services.users.account_settings import GOOGLE_KEY, PHONE_KEY

        own = (PHONE_KEY, GOOGLE_KEY, WORRIES_KEY, "welcome", "goal_setup")  # and the Welcome and goal setup chats (coach/welcome, coach/goal_setup)
        kept = {key: value for key, value in (user.details or {}).items() if key in own}
        user_data["details"] = {**{k: v for k, v in user_data["details"].items() if k not in own}, **kept}
    for key, value in user_data.items():
        if key not in _PROTECTED_FIELDS:
            setattr(user, key, value)

    user.update_date = str(datetime.now())

    # Update user in database
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    user = UserRead.model_validate(user)

    return user


async def update_user_avatar(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    avatar_file: UploadFile | None = None,
):
    # Get user
    statement = select(User).where(User.id == current_user.id)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=400,
            detail="User does not exist",
        )

    # RBAC check
    await rbac_check(request, current_user, "update", user.user_uuid, db_session)

    # Upload avatar with security validation
    if avatar_file and avatar_file.filename:
        try:
            name_in_disk = await upload_avatar(avatar_file, user.user_uuid)
            user.avatar_image = name_in_disk
        except Exception as e:
            raise HTTPException(
                status_code=400,
                detail=f"Avatar upload failed: {e!s}",
            )

    # Update user in database
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    user = UserRead.model_validate(user)

    return user


async def update_user_profile_cover(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    cover_file: UploadFile | None = None,
):
    # Get user
    statement = select(User).where(User.id == current_user.id)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=400,
            detail="User does not exist",
        )

    # RBAC check
    await rbac_check(request, current_user, "update", user.user_uuid, db_session)

    if cover_file and cover_file.filename:
        try:
            name_in_disk = await upload_profile_cover(cover_file, user.user_uuid)
            profile = dict(user.profile or {})
            header = dict(profile.get("header") or {})
            header["coverImage"] = name_in_disk
            profile["header"] = header
            user.profile = profile
        except Exception as e:
            raise HTTPException(
                status_code=400,
                detail=f"Profile cover upload failed: {e!s}",
            )

    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    user = UserRead.model_validate(user)

    return user


async def upload_user_profile_featured_image(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    image_file: UploadFile | None = None,
) -> dict:
    # Get user
    statement = select(User).where(User.id == current_user.id)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=400,
            detail="User does not exist",
        )

    # RBAC check
    await rbac_check(request, current_user, "update", user.user_uuid, db_session)

    if not image_file or not image_file.filename:
        raise HTTPException(status_code=400, detail="Image file is required")

    try:
        name_in_disk = await upload_profile_featured_image(image_file, user.user_uuid)
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Featured image upload failed: {e!s}",
        )

    return {
        "filename": name_in_disk,
        "user_uuid": user.user_uuid,
    }


async def update_user_password(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    user_id: int,
    form: UserUpdatePassword,
):
    """
    Update user password.

    SECURITY: Users can only change their own password. This function:
    1. Validates that user_id matches current_user.id (IDOR protection)
    2. Verifies the old password before allowing change
    3. Validates password complexity requirements
    """
    
    # Users can ONLY change their own password
    if current_user.id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only change your own password",
        )

    # Validate new password complexity
    validation_result = validate_password_complexity(form.new_password)
    if not validation_result.is_valid:
        raise HTTPException(
            status_code=400,
            detail={
                "code": "WEAK_PASSWORD",
                "message": "Password does not meet security requirements",
                "errors": validation_result.errors,
                "requirements": validation_result.requirements,
            },
        )

    # Get user (we already verified it's the current user)
    statement = select(User).where(User.id == user_id)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=400,
            detail="User does not exist",
        )

    # Verify old password before allowing change
    if not security_verify_password(form.old_password, user.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Wrong password"
        )

    # Update user
    user.password = security_hash_password(form.new_password)
    user.update_date = str(datetime.now())

    # Update user in database
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    user = UserRead.model_validate(user)

    return user


async def read_user_by_id(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    user_id: int,
):
    """
    Get user by ID.

    SECURITY: Returns 404 with generic message to prevent user enumeration.
    Returns UserReadPublic to exclude sensitive fields (is_superadmin, signup_method).
    """
    # Get user
    statement = select(User).where(User.id == user_id)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="Resource not found",  # Generic message prevents enumeration
        )

    return UserReadPublic.model_validate(user)


async def read_user_by_uuid(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    user_uuid: str,
):
    """
    Get user by UUID.

    SECURITY: Returns 404 with generic message to prevent user enumeration.
    Returns UserReadPublic to exclude sensitive fields (is_superadmin, signup_method).
    """
    # Get user
    statement = select(User).where(User.user_uuid == user_uuid)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="Resource not found",  # Generic message prevents enumeration
        )

    return UserReadPublic.model_validate(user)


async def read_user_by_username(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    username: str,
):
    """
    Get user by username.

    SECURITY: Returns 404 with generic message to prevent username enumeration.
    Returns UserReadPublic to exclude sensitive fields (is_superadmin, signup_method).
    """
    # Get user
    statement = select(User).where(User.username == username)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="Resource not found",  # Generic message prevents enumeration
        )

    return UserReadPublic.model_validate(user)


async def get_user_session(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
) -> UserSession:
    # Get user
    statement = select(User).where(User.user_uuid == current_user.user_uuid)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=400,
            detail="User does not exist",
        )

    user = UserRead.model_validate(user)

    # Get roles and orgs in a single JOIN query (avoids N+1)
    statement = (
        select(Role, Organization)
        .join(UserOrganization, UserOrganization.role_id == Role.id)
        .join(Organization, Organization.id == UserOrganization.org_id)
        .where(UserOrganization.user_id == user.id)
    )
    results = db_session.exec(statement).all()

    roles = []

    for role, org in results:
        roles.append(
            UserRoleWithOrg(
                role=RoleRead.model_validate(role),
                org=OrganizationRead.model_validate(org),
            )
        )

    user_session = UserSession(
        user=user,
        roles=roles,
    )

    return user_session


async def authorize_user_action(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    resource_uuid: str,
    action: Literal["create", "read", "update", "delete"],
):
    # Get user
    statement = select(User).where(User.user_uuid == current_user.user_uuid)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=400,
            detail="User does not exist",
        )

    # RBAC check
    authorized = (
        await authorization_verify_based_on_roles_and_authorship(
            request, current_user.id, action, resource_uuid, db_session
        )
    )

    if authorized:
        return True
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to perform this action",
        )


async def delete_user_by_id(
    request: Request,
    db_session: Session,
    current_user: PublicUser | AnonymousUser,
    user_id: int,
):
    # Get user
    statement = select(User).where(User.id == user_id)
    user = db_session.exec(statement).first()

    if not user:
        raise HTTPException(
            status_code=400,
            detail="User does not exist",
        )

    # RBAC check
    await rbac_check(request, current_user, "delete", user.user_uuid, db_session)

    freeze_exits(db_session, user_id)  # schools keep a supported learner's EPP record
    # Remove org memberships first (no CASCADE on this FK)
    for uo in db_session.exec(select(UserOrganization).where(UserOrganization.user_id == user_id)).all():
        db_session.delete(uo)

    db_session.flush()

    # Delete user (all other FKs have ondelete="CASCADE")
    delete_user_and_files(db_session, user)  # their uploads go with the account

    return {"detail": "User deleted successfully"}


# Utils & Security functions


async def security_get_user(request: Request, db_session: Session, email: str) -> User | None:
    """
    Get user by email for security/authentication purposes.

    Returns None if user doesn't exist (rather than throwing an exception)
    to allow the caller to handle the "user not found" case appropriately
    and prevent email enumeration vulnerabilities.
    """
    # Check if user exists
    user = find_user(db_session, email)  # sign in with the main email or any spare (DEV-197)
    if not user:
        return None

    user = User(**user.model_dump())

    return user


## 🔒 RBAC Utils ##


async def rbac_check(
    request: Request,
    current_user: PublicUser | AnonymousUser,
    action: Literal["create", "read", "update", "delete"],
    user_uuid: str,
    db_session: Session,
):
    if action == "create" or action == "read":
        if current_user.id == 0:  # if user is anonymous
            return True
        else:
            await authorization_verify_based_on_roles_and_authorship(
                request, current_user.id, "create", "user_x", db_session
            )

    else:
        await authorization_verify_if_user_is_anon(current_user.id)

        # if user is the same as the one being read
        if current_user.user_uuid == user_uuid:
            return True

        await authorization_verify_based_on_roles_and_authorship(
            request, current_user.id, action, user_uuid, db_session
        )


## 🔒 RBAC Utils ##
