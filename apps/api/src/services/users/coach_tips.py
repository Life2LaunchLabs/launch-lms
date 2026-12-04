"""First-time tips from Coach (CH-23, CH-24): which ones the learner has dismissed.

The tips themselves live in the web app; the account keeps only the keys of dismissed tips
(``User.details["coach_tips"]``) so a dismissed tip never comes back, on any device.
"""

from __future__ import annotations

import re
from datetime import datetime

from fastapi import HTTPException
from sqlmodel import Session

from src.db.users import PublicUser, User

KEY = "coach_tips"
TIP_KEY = re.compile(r"^[a-z0-9][a-z0-9_.:-]{0,79}$")
MAX_TIPS = 500


def _user(db: Session, current_user: PublicUser) -> User:
    user = db.get(User, current_user.id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _dismissed(user: User) -> dict:
    details = user.details if isinstance(user.details, dict) else {}
    saved = details.get(KEY)
    return saved.get("dismissed", {}) if isinstance(saved, dict) and isinstance(saved.get("dismissed"), dict) else {}


def get_mine(db: Session, current_user: PublicUser) -> dict:
    return {"dismissed": sorted(_dismissed(_user(db, current_user)))}


def dismiss(db: Session, current_user: PublicUser, tip_key: str) -> dict:
    if not TIP_KEY.match(tip_key or ""):
        raise HTTPException(status_code=400, detail="Unknown tip")
    user = _user(db, current_user)
    dismissed = dict(_dismissed(user))
    if tip_key not in dismissed and len(dismissed) < MAX_TIPS:
        dismissed[tip_key] = datetime.utcnow().isoformat()
        details = dict(user.details) if isinstance(user.details, dict) else {}
        details[KEY] = {"dismissed": dismissed}
        user.details = details  # a new dict, so the JSON column sees the change
        db.add(user)
        db.commit()
    return {"dismissed": sorted(dismissed)}
