
from config.config import get_launchlms_config
from fastapi import APIRouter, Depends
from sqlmodel import Session
from src.core.build_info import build_info
from src.core.capabilities import CORE_CAPABILITIES
from src.core.events.database import get_db_session
from src.services.orgs.owner import owner_org

router = APIRouter()


def _strip_port(domain: str) -> str:
    """Strip port from a domain string (e.g. 'localhost:3000' -> 'localhost')."""
    return domain.split(":")[0] if ":" in domain else domain


@router.get("/info")
async def get_instance_info(db_session: Session = Depends(get_db_session)):
    """Public endpoint returning instance configuration."""
    # Get default org slug (first org by ID)
    default_org_slug = "default"
    try:
        first_org = owner_org(db_session)
        if first_org:
            default_org_slug = first_org.slug
    except Exception:
        pass

    config = get_launchlms_config()
    frontend_domain = config.hosting_config.frontend_domain
    top_domain = _strip_port(frontend_domain)

    return {
        "multi_org_enabled": CORE_CAPABILITIES["multi_org"],
        "capabilities": CORE_CAPABILITIES,
        "default_org_slug": default_org_slug,
        "frontend_domain": frontend_domain,
        "top_domain": top_domain,
    }


@router.get("/build")
async def get_build_info():
    """Public endpoint returning build metadata for deploy verification."""
    info = build_info()
    if info is None:
        return {
            "version": "unknown",
            "commit_sha": "unknown",
            "image_ref": "unknown",
            "released_at": "unknown",
            "alembic_head": "unknown",
        }

    return info


@router.get("/coach-face")
def get_coach_face(db_session: Session = Depends(get_db_session)):
    """The avatar set Coach shows (CH-50), or ``{"set": null}`` for the default art pack built into the app."""
    from src.services.coach.avatars import active_set
    from src.services.demo.providers import platform_read

    # Coach settings live in the control database; inside a demo (and the Coach sandbox) the session reads a copy.
    return {"set": platform_read(db_session, active_set)}
