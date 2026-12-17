import logging

from fastapi import Depends, HTTPException, Request, status
from sqlmodel import Session, select
from src.core.events.database import get_db_session
from src.db.user_organizations import UserOrganization
from src.db.users import PublicUser, User
from src.services.orgs.owner import owner_org

logger = logging.getLogger(__name__)


def is_user_superadmin(user_id: int, db_session: Session) -> bool:
    """Check if a user is a superadmin by querying the database directly."""
    statement = select(User).where(User.id == user_id)
    user = db_session.exec(statement).first()
    if not user or not user.is_superadmin:
        return False
    from src.services.user_tests.settings import enabled, is_test_address

    if is_test_address(user.email):
        # A platform_admin test persona (DEV-379): only where user tests are on, which is unstable alone.
        return enabled()
    return True


def is_user_owner_org_admin(user_id: int, db_session: Session) -> bool:
    """True for an admin of the first (owner) org. Platform tools ignore this; see require_superadmin."""
    from src.services.demo.context import current_demo

    if current_demo.get():
        return False
    from src.security.rbac.constants import ADMIN_ROLE_ID

    owner = owner_org(db_session)
    if not owner or owner.id is None:
        return False

    membership = db_session.exec(
        select(UserOrganization).where(
            UserOrganization.user_id == user_id,
            UserOrganization.org_id == owner.id,
            UserOrganization.role_id == ADMIN_ROLE_ID,
        )
    ).first()
    return membership is not None


async def _get_current_user_lazy(request: Request, db_session: Session = Depends(get_db_session)):
    """Lazy wrapper to avoid circular import (rbac -> superadmin -> auth -> users -> rbac)."""
    from src.security.auth import get_current_user
    return await get_current_user(request, db_session)


async def require_superadmin(
    current_user: PublicUser = Depends(_get_current_user_lazy),
    db_session: Session = Depends(get_db_session),
) -> PublicUser:
    """FastAPI dependency for platform tools: only users flagged `is_superadmin` pass.

    Admins of the owner org are ordinary org admins here; their org role grants nothing platform-wide.
    """
    from src.db.users import AnonymousUser

    if isinstance(current_user, AnonymousUser):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    if not is_user_superadmin(current_user.id, db_session):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform admin access required",
        )

    return current_user
