"""Coach versions (CO-9): each agent keeps unsaved changes until Save as version.

An agent's pages edit its working copy. Save as version freezes the abilities, models, playbooks, routines,
matching and face into the agent's next numbered version (a coach_release row), which becomes its current one.
Roll back makes an earlier version current again. Learners get the live agent's current version, mirrored in
coach_policy.live_release_id; another agent reaches learners only through Make live (agents.make_live).
Turning Coach on or off, provider keys and the conversation starters apply at once.
"""

from __future__ import annotations

from datetime import datetime

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.coach import CoachAgent, CoachPlaybook, CoachPolicy, CoachRelease
from src.db.users import PublicUser, User
from src.services.coach import agent_store
from src.services.coach import policy as coach_policy

ABILITY_LABELS = {key: label for key, _group, label, _detail in coach_policy.ABILITIES}


def _quoted(item: dict, key: str) -> str:
    return f"“{item.get(key) or 'Untitled'}”"


def _list_changes(old: list[dict], new: list[dict], uuid_key: str, title_key: str, noun: str) -> list[str]:
    before = {item[uuid_key]: item for item in old}
    after = {item[uuid_key]: item for item in new}
    changes = []
    for uuid, item in after.items():
        previous = before.get(uuid)
        if previous is None:
            changes.append(f"Added {noun} {_quoted(item, title_key)}")
        elif previous != item:
            fields = {key for key in item if item.get(key) != previous.get(key)}
            if fields == {"enabled"}:
                changes.append(f"Turned {'on' if item['enabled'] else 'off'} {noun} {_quoted(item, title_key)}")
            else:
                changes.append(f"Edited {noun} {_quoted(item, title_key)}")
    changes += [f"Removed {noun} {_quoted(item, title_key)}" for uuid, item in before.items() if uuid not in after]
    kept = [uuid for uuid in after if uuid in before]
    if kept != [uuid for uuid in before if uuid in after]:
        changes.append(f"Reordered {noun}s")
    return changes


def changes(old: dict | None, new: dict) -> list[str]:
    """What differs between two snapshots, in words an admin recognizes."""
    if old is None:
        return ["The first version"]
    old, new = agent_store.normalized(old), agent_store.normalized(new)
    found = _list_changes(old.get("playbooks") or [], new.get("playbooks") or [], "playbook_uuid", "title", "playbook")
    old_routines, new_routines = coach_policy.routines_of(old.get("routines") or {}), coach_policy.routines_of(new.get("routines") or {})
    for trigger, value in coach_policy.TRIGGERS.items():
        was, now = old_routines[trigger], new_routines[trigger]
        if was["instructions"] != now["instructions"]:
            found.append(f"Edited the routine for “{value['label']}”")
        if was["tier"] != now["tier"]:
            found.append(f"“{value['label']}” now runs on {now['tier'].capitalize()}")
    old_abilities, new_abilities = old.get("abilities") or {}, new.get("abilities") or {}
    for key, label in ABILITY_LABELS.items():
        was, now = old_abilities.get(key, True), new_abilities.get(key, True)
        if was != now:
            found.append(f"Turned {'on' if now else 'off'} “{label}”")
    old_tiers, new_tiers = old.get("tiers") or {}, new.get("tiers") or {}
    for tier in ("fast", "standard", "deep"):
        was, now = old_tiers.get(tier) or {}, new_tiers.get(tier) or {}
        if was != now:
            model = (now.get("model") or "").strip()
            found.append(f"{tier.capitalize()} now runs {model}" if model and model != was.get("model") else f"Changed the {tier.capitalize()} model settings")
    match_was, match_now = coach_policy.playbook_match.matching_settings(old.get("matching")), coach_policy.playbook_match.matching_settings(new.get("matching"))
    if match_was["min_similarity"] != match_now["min_similarity"]:
        found.append(f"Playbooks now need a similarity of {match_now['min_similarity']:.2f}")
    if match_was["max_chars"] != match_now["max_chars"]:
        found.append(f"Playbooks can now add up to {match_now['max_chars']:,} characters")
    was_tools, now_tools = old.get("tool_instructions") or {}, new.get("tool_instructions") or {}
    for key, label in ABILITY_LABELS.items():
        if was_tools.get(key, "") != now_tools.get(key, ""):
            found.append(f"Edited the instructions for “{label}”")
    was_faces, now_faces = old.get("face_rules") or {}, new.get("face_rules") or {}
    for face in sorted(set(was_faces) | set(now_faces)):
        if was_faces.get(face) != now_faces.get(face):
            found.append(f"Edited when Coach looks {face}")
    if "face" in new and old.get("face") != new.get("face"):
        found.append("Changed the face" if new.get("face") else "Went back to the default face")
    return found


def _live(db: Session) -> CoachRelease | None:
    """The version learners get: the live agent's current version."""
    policy = db.get(CoachPolicy, coach_policy.POLICY_ID)
    return db.get(CoachRelease, policy.live_release_id) if policy and policy.live_release_id else None


def summary(db: Session, agent: CoachAgent | None = None) -> dict:
    """For an agent's header: its current version and what its unsaved changes are."""
    agent = agent or agent_store.live_agent(db)
    current = agent_store.current_version(db, agent)
    number = current.number if current else None
    return {"live_number": number, "current_number": number, "draft_changes": changes(current.snapshot if current else None, coach_policy.draft_snapshot(db, agent))}


def check_runnable(db: Session, snapshot: dict) -> None:
    """What learners get must leave Coach able to run when it is on."""
    policy = db.get(CoachPolicy, coach_policy.POLICY_ID)
    if not policy or not policy.enabled:
        return
    standard = (snapshot.get("tiers") or {}).get("standard") or {}
    keys = {key.key_uuid for key in coach_policy.list_keys(db)}
    if standard.get("key_uuid") not in keys or not (standard.get("model") or "").strip():
        raise HTTPException(status_code=422, detail="Coach is on, so learners need this version to have a Standard key and model. Set them under Model first.")


def point_learners_at(db: Session, version: CoachRelease) -> None:
    policy = db.get(CoachPolicy, coach_policy.POLICY_ID) or CoachPolicy(id=coach_policy.POLICY_ID)
    policy.live_release_id = version.id
    db.add(policy)


def _make_current(db: Session, agent: CoachAgent, version: CoachRelease) -> None:
    """An agent's current version; for the live agent that is what learners get."""
    if agent.live:
        check_runnable(db, version.snapshot)
        point_learners_at(db, version)
    agent.current_version_id = version.id
    db.add(agent)


def release(db: Session, current_user: PublicUser | None, note: str = "", agent: CoachAgent | None = None) -> CoachRelease:
    """Save as version: freeze the agent's working copy into its next version and make it current."""
    agent = agent_store.writable(db, agent)
    snapshot = coach_policy.draft_snapshot(db, agent)
    current = agent_store.current_version(db, agent)
    found = changes(current.snapshot if current else None, snapshot)
    if current is not None and not found:
        raise HTTPException(status_code=422, detail=f"Nothing changed since version {current.number}.")
    number = (db.exec(select(CoachRelease.number).where(CoachRelease.agent_id == agent.id).order_by(CoachRelease.number.desc())).first() or 0) + 1  # type: ignore[attr-defined]
    row = CoachRelease(
        release_uuid=agent_store.new_uuid("coach_release"), agent_id=agent.id, number=number, snapshot=snapshot, changes=found,
        note=note.strip(), released_by_user_id=current_user.id if current_user else None, released_at=datetime.utcnow(),
    )
    if agent.live:
        check_runnable(db, snapshot)
    db.add(row)
    db.flush()
    _make_current(db, agent, row)
    db.commit()
    db.refresh(row)
    return row


def _find(db: Session, agent: CoachAgent, release_uuid: str) -> CoachRelease:
    found = db.exec(select(CoachRelease).where(CoachRelease.release_uuid == release_uuid, CoachRelease.agent_id == agent.id)).first()
    if found is None:
        raise HTTPException(status_code=404, detail="Version not found.")
    return found


def roll_back(db: Session, current_user: PublicUser, release_uuid: str, agent: CoachAgent | None = None) -> CoachRelease:
    """Make an earlier version of the agent current again (CO-9 R7). Its unsaved changes stay as they are."""
    agent = agent_store.writable(db, agent)
    earlier = _find(db, agent, release_uuid)
    if agent.current_version_id == earlier.id:
        raise HTTPException(status_code=422, detail=f"Version {earlier.number} is already current.")
    _make_current(db, agent, earlier)
    db.commit()
    return earlier


def discard_draft(db: Session, current_user: PublicUser, agent: CoachAgent | None = None) -> None:
    """Throw away the agent's unsaved changes: back to its current version."""
    agent = agent_store.writable(db, agent)
    current = agent_store.current_version(db, agent)
    if current is None:
        raise HTTPException(status_code=422, detail="There is no saved version to go back to yet.")
    restore(db, agent, agent_store.normalized(current.snapshot), current_user.id)
    db.commit()


def restore(db: Session, agent: CoachAgent, snapshot: dict, user_id: int | None, fresh_uuids: bool = False) -> None:
    """Make the agent's working copy match a snapshot: settings and playbooks. ``fresh_uuids`` copies playbooks as new ones."""
    now = datetime.utcnow()
    agent_store.save_settings(db, agent, user_id, abilities=dict(snapshot.get("abilities") or {}), tiers=dict(snapshot.get("tiers") or {}),
                              routines=coach_policy.routines_of(snapshot.get("routines") or {}),
                              matching=coach_policy.playbook_match.matching_settings(snapshot.get("matching")), face=snapshot.get("face"),
                              tool_instructions=dict(snapshot.get("tool_instructions") or {}), face_rules=dict(snapshot.get("face_rules") or {}))
    items = snapshot.get("playbooks") or []
    rows = {row.playbook_uuid: row for row in agent_store.playbooks_of(db, agent)}
    wanted = set() if fresh_uuids else {item["playbook_uuid"] for item in items}
    for uuid, row in rows.items():
        if uuid not in wanted:
            db.delete(row)
    db.flush()
    for position, item in enumerate(items):
        uuid = agent_store.new_uuid("coach_playbook") if fresh_uuids else item["playbook_uuid"]
        row = rows.get(uuid) if not fresh_uuids else None
        if row is None:
            taken = db.exec(select(CoachPlaybook).where(CoachPlaybook.playbook_uuid == uuid)).first()
            uuid = agent_store.new_uuid("coach_playbook") if taken else uuid  # a uuid another agent holds is copied as a new one
            row = CoachPlaybook(playbook_uuid=uuid, agent_id=agent.id, created_at=now)
        for name in ("title", "used_when", "body", "always", "enabled"):
            setattr(row, name, item[name])
        row.moment = item.get("moment")
        row.position, row.updated_by_user_id, row.updated_at = position, user_id, now
        db.add(row)


def _release_dict(row: CoachRelease, live_id: int | None, names: dict[int, str]) -> dict:
    return {
        "release_uuid": row.release_uuid, "number": row.number, "note": row.note, "changes": list(row.changes or []),
        "released_at": row.released_at, "released_by": names.get(row.released_by_user_id or 0, ""), "live": row.id == live_id, "current": row.id == live_id,
    }


def releases_view(db: Session, agent: CoachAgent | None = None) -> dict:
    agent = agent or agent_store.live_agent(db)
    rows = agent_store.versions_of(db, agent)
    ids = {row.released_by_user_id for row in rows if row.released_by_user_id}
    users = db.exec(select(User).where(User.id.in_(ids))).all() if ids else []  # type: ignore[union-attr]
    names = {int(user.id): " ".join(part for part in (user.first_name, user.last_name) if part) or user.username for user in users if user.id}  # type: ignore[arg-type]
    from src.services.coach import scenarios

    def tests(snapshot: dict) -> dict | None:
        """The newest finished test run on this exact snapshot, if there is one."""
        run = scenarios.latest_run(db, snapshot, finished=True)
        return scenarios.run_dict(run) if run else None

    return {
        **summary(db, agent), "draft_tests": tests(coach_policy.draft_snapshot(db, agent)),
        "releases": [{**_release_dict(row, agent.current_version_id, names), "tests": tests(row.snapshot)} for row in rows],
    }
