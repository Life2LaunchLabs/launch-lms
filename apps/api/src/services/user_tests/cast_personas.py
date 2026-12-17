"""Personas from the demo cast (C-11, DEV-378): a fresh persona account that starts as a cast member.

The persona keeps its own sealed login on the test domain (handle.cohort@test domain, the console's
password), so cohorts sign in the same way. Only its starting data comes from the cast: the person's
name, profile, goals and history in the main organization are copied in. Only demo users are ever
copied (services/demo/cast.find), never a real account.
"""

import json

from fastapi import HTTPException
from sqlmodel import Session
from src.db.users import User


def fill_from_cast(db: Session, item) -> None:
    """Check a persona request and fill its name and brief from the cast person it names."""
    if not item.cast:
        if not item.first_name:
            raise HTTPException(422, "Give each persona a first name, or a cast handle.")
        return
    from src.services.demo.cast import find
    from src.services.user_tests.personas import FROM_CAST

    if item.start_state not in FROM_CAST:
        raise HTTPException(422, "A persona from the demo cast starts with their account: use has_account or platform_admin.")
    try:
        member, user = find(db, item.cast)
    except HTTPException:
        raise HTTPException(422, f"There is no one called {item.cast!r} in the demo cast. list_demo_cast shows who is.") from None
    item.cast = member.handle or item.cast
    item.first_name = item.first_name or user.first_name or member.handle or "Learner"
    item.last_name = item.last_name or user.last_name or ""
    item.brief = item.brief or "; ".join(part for part in (member.role_line, member.description) if part)


def copy_into(db: Session, handle: str, persona_user: User, main_org_id: int) -> dict:
    """Copy the cast person's profile, goals and history in the main organization into the persona."""
    from src.services.demo.cast import find
    from src.services.demo.copy import copy_account
    from src.services.demo.media import copy_user_files

    _, source = find(db, handle)

    def swap(value):
        return json.loads(json.dumps(value or {}).replace(source.user_uuid, persona_user.user_uuid))

    persona_user.bio = source.bio or ""
    persona_user.avatar_image = (source.avatar_image or "").replace(source.user_uuid, persona_user.user_uuid)
    persona_user.profile = swap(source.profile)
    persona_user.details = {**swap(source.details), "cast": handle}
    db.add(persona_user)
    copied = copy_account(db, source, persona_user, {main_org_id})
    copy_user_files(source.user_uuid, persona_user.user_uuid)
    db.commit()
    db.refresh(persona_user)
    return copied
