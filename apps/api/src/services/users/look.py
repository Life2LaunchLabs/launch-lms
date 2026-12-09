"""A person's look: their theme for the whole app (DEV-351), saved under user.details so it follows the account.

The portfolio's layout keeps the look they pick in the look picker (portfolio_display); each pick is mirrored here,
so the web (LookSync) can put the account's look on from the session on any device, portfolio visited or not.
Accounts made before the Launch look were saved as Playful by migration b7c1d9e3f5a2, so nothing changed under them;
new accounts have nothing saved and wear Launch.
"""

import logging
import re

import redis
from config.config import get_launchlms_config
from sqlmodel import Session

from src.db.users import PublicUser, User
from src.services.demo.context import cache_key

logger = logging.getLogger(__name__)

DETAILS_KEY = "look"
DEFAULT_LOOK = "launch"
# The look accounts made before Launch were given, so their app looks as it did.
BEFORE_LAUNCH = "playful"
LOOKS = {"launch", "playful", "professional", "gallery", "volt", "arcade"}
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def account_look(user: User | PublicUser | None) -> dict | None:
    """The look saved on the account ({"look", "accent"}), or None when there is none."""
    saved = (getattr(user, "details", None) or {}).get(DETAILS_KEY) if user else None
    if not isinstance(saved, dict) or saved.get("look") not in LOOKS:
        return None
    accent = saved.get("accent")
    return {"look": saved["look"], "accent": accent.lower() if isinstance(accent, str) and HEX.match(accent) else None}


def default_look(user: User | PublicUser | None) -> str:
    """The look the account wears while none is picked on the portfolio: its saved one, else Launch."""
    saved = account_look(user)
    return saved["look"] if saved else DEFAULT_LOOK


def remember_look(db: Session, user_id: int, look: str | None, accent: str | None) -> None:
    """Mirror a look picked on the portfolio onto the account. A look not picked keeps the account's own."""
    user = db.get(User, user_id)
    if user is None:
        return
    current = account_look(user)
    chosen = look if look in LOOKS else (current["look"] if current else DEFAULT_LOOK)
    value = {"look": chosen, "accent": accent.lower() if isinstance(accent, str) and HEX.match(accent) else None}
    if current == value:
        return
    user.details = {**(user.details or {}), DETAILS_KEY: value}
    db.add(user)
    db.commit()
    _drop_cached_session(user_id)


def _drop_cached_session(user_id: int) -> None:
    """The session (routers/users, cached in Redis) carries the details: drop its copy so the next page load has the
    new look. Without Redis there is no copy."""
    try:
        connection = get_launchlms_config().redis_config.redis_connection_string
        if connection:
            redis.Redis.from_url(connection, socket_connect_timeout=2).delete(cache_key(f"session:{user_id}"))
    except Exception:
        logger.debug("Session cache invalidation failed for user %s", user_id, exc_info=True)
