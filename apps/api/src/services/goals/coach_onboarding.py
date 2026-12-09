"""Onboarding with Coach (GS-1, rules CH-01 to CH-09): a new learner's first phase and starter plan.

Coach asks three things, one at a time: what to call them, where they are in life, and the biggest
thing on their mind. Each question offers choices, takes a typed answer, and can be skipped (CH-03,
CH-07). The answers make the learner's first phase and drop a starter plan into it (CH-04 to CH-06).
A skipped question falls back to a default (CH-08): the name on their account, a first phase called
Getting started, and the phase's Not sure yet plan (a general one when the phase was skipped).

Starter plans live in the platform organization (the owner organization) with fixed template uuids,
``starter_plan_a`` to ``starter_plan_p``, as on the v0.13.0 starter plans page (C-6). Until a plan is
published, onboarding still makes the phase and lands the learner on it with no plan.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime
from uuid import uuid4

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from src.db.goals import Goal, GoalSource, GoalTemplate, GoalTemplateVersion
from src.db.life_plans import LifePlan
from src.db.users import PublicUser, User

DEFAULT_PHASE_TITLE = "Getting started"
GENERAL_PLAN = "f"  # Figure out what's next: the Not sure yet plan when the phase was skipped.

# The 16 starter plans: letter -> title (the template's own title wins once it exists).
PLANS: dict[str, str] = {
    "a": "Find what you're into", "b": "Get ready for high school", "c": "Get on track in school",
    "d": "Make something I'm proud of", "e": "Earn my own money", "f": "Figure out what's next",
    "g": "Get into college or training", "h": "Pay for school", "i": "Get a job", "j": "Explore a trade",
    "k": "Pick my major or program", "l": "Land an internship", "m": "Change careers", "n": "Grow where I work",
    "o": "Get my money in order", "p": "Make the most of a gap year",
}

# Life phases (CH-04) and their goal choices (CH-05): (choice key, wording, starter plan letter).
# The Not sure yet plan is the phase's own ``not_sure``.
PHASES: dict[str, dict] = {
    "middle": {
        "label": "Middle school", "detail": "At school or at home", "kind": "school",
        "activity": {"kind": "learning", "level": "middle"}, "not_sure": "a",
        "goals": [
            ("into", "Find what you're into", "a"), ("ready_hs", "Get ready for high school", "b"),
            ("grades", "Get my grades where I want them", "c"), ("proud", "Make something I'm proud of", "d"),
            ("money", "Earn my own money", "e"),
        ],
    },
    "high": {
        "label": "High school", "detail": "At school or at home", "kind": "school",
        "activity": {"kind": "learning", "level": "high"}, "not_sure": "f",
        "goals": [
            ("after", "Figure out what's after high school", "f"), ("college", "Get into college or training", "g"),
            ("pay", "Pay for college", "h"), ("job", "Get my first job", "i"),
            ("trade", "Explore a trade or apprenticeship", "j"), ("graduate", "Stay on track to graduate", "c"),
        ],
    },
    "college": {
        "label": "College or training", "detail": "", "kind": "study",
        "activity": {"kind": "learning", "level": "uni"}, "not_sure": "k",
        "goals": [
            ("major", "Pick my major or program", "k"), ("internship", "Land an internship", "l"),
            ("pay", "Pay for school", "h"), ("finish", "Stay on track to finish", "c"),
            ("job", "Get a job after school", "i"),
        ],
    },
    "working": {
        "label": "Working", "detail": "", "kind": "work",
        "activity": {"kind": "working"}, "not_sure": "f",
        "goals": [
            ("next", "Figure out my next move", "f"), ("better_job", "Find a better job", "i"),
            ("change", "Change careers", "m"), ("school", "Go back to school or training", "g"),
            ("grow", "Grow where I work", "n"), ("money", "Get my money in order", "o"),
        ],
    },
    "other": {
        "label": "Something else", "detail": "", "kind": "other",
        "activity": None, "not_sure": "f",
        "goals": [
            ("next", "Figure out my next move", "f"), ("gap", "Make the most of a gap year", "p"),
            ("school", "Get into school or training", "g"), ("work", "Find work", "i"),
            ("money", "Get my money in order", "o"),
        ],
    },
}

# Extra words that point at a plan when a learner types their own goal (CH-05).
HINTS: dict[str, str] = {
    "a": "interests hobbies like into explore curious passion fun", "b": "high freshman ninth middle ready",
    "c": "grades gpa study class classes homework track graduate pass failing finish credits",
    "d": "make build create art project proud draw music video design",
    "e": "earn money cash allowance babysit mow sell side hustle", "f": "next future figure plan unsure what after",
    "g": "college apply application university admission school training program back",
    "h": "pay afford tuition scholarship aid fafsa loans cost",
    "i": "job work hired employment resume summer paid money apply part time",
    "j": "trade apprenticeship electrician welding plumbing carpentry mechanic hands", "k": "major program degree field",
    "l": "internship intern", "m": "change switch career pivot new field", "n": "raise promotion grow manager boss",
    "o": "budget save saving debt money bills finances credit", "p": "gap year travel volunteer break",
}
_WORD = re.compile(r"[a-z']+")
_STOP = {"i", "a", "an", "the", "to", "my", "me", "and", "or", "of", "for", "in", "on", "just", "want", "get", "honestly", "really",
         "this", "that", "be", "is", "it", "so", "some", "do", "can", "how", "need", "would", "like_to"}


class OnboardingAnswers(BaseModel):
    """The learner's answers. Leave a field out (or empty) when they skipped it (CH-07)."""
    name: str | None = Field(default=None, max_length=80)
    phase: str | None = Field(default=None, max_length=20)  # a PHASES key; "other" goes with phase_text
    phase_text: str | None = Field(default=None, max_length=120)  # what they typed for Something else
    goal: str | None = Field(default=None, max_length=40)  # a goal choice key, or "not_sure"
    goal_text: str | None = Field(default=None, max_length=200)  # what they typed for their goal
    # The first phase as the learner kept or changed it on Welcome's ending (nothing assumed, 2026-12-08). Set
    # ``confirmed`` with them; without it the phase gets the suggestions, as before.
    confirmed: bool = False
    phase_title: str | None = Field(default=None, max_length=120)
    starts: str | None = Field(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    months: int | None = Field(default=None, ge=1, le=120)
    activity: dict | None = None


def _clean(value: str | None) -> str:
    return " ".join((value or "").split())


def _words(text: str) -> set[str]:
    return {word.strip("'") for word in _WORD.findall(text.lower())} - _STOP


def match_plan(text: str, phase: str | None) -> str:
    """The starter plan closest to a typed goal; the phase's Not sure yet plan when nothing is close (CH-05)."""
    words = _words(text)
    fallback = PHASES[phase]["not_sure"] if phase in PHASES else GENERAL_PLAN
    if not words:
        return fallback
    in_phase = {letter for _, _, letter in PHASES[phase]["goals"]} if phase in PHASES else set(PLANS)
    best, best_score = fallback, 0.0
    for letter, title in PLANS.items():
        wording = " ".join(label for group in PHASES.values() for _, label, plan in group["goals"] if plan == letter)
        vocabulary = _words(f"{title} {wording} {HINTS.get(letter, '')}")
        score = len(words & vocabulary) + (0.5 if letter in in_phase else 0)
        if words & vocabulary and score > best_score:
            best, best_score = letter, score
    return best


def choices() -> dict:
    """What Coach offers at each question (CH-02 to CH-05)."""
    return {
        "phases": [{"key": key, "label": phase["label"], "detail": phase["detail"]} for key, phase in PHASES.items() if key != "other"],
        "goals": {key: [{"key": choice, "label": label} for choice, label, _ in phase["goals"]] for key, phase in PHASES.items()},
        "default_phase_title": DEFAULT_PHASE_TITLE,
    }


def _owner_org_id(db: Session) -> int | None:
    from src.security.access.access import owner_org_id

    return owner_org_id(db)


def starter_template(db: Session, letter: str) -> tuple[GoalTemplate, GoalTemplateVersion] | None:
    """A starter plan in the platform organization and its published version, when it has one."""
    org_id = _owner_org_id(db)
    template = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == f"starter_plan_{letter}", GoalTemplate.org_id == org_id)).first()
    if template is None or not template.published_version_id:
        return None
    version = db.get(GoalTemplateVersion, template.published_version_id)
    return (template, version) if version else None


def resolve(answers: OnboardingAnswers) -> dict:
    """The phase and plan the answers lead to, with the defaults for skipped questions (CH-08)."""
    phase_key = answers.phase if answers.phase in PHASES else None
    typed_phase = _clean(answers.phase_text)
    if typed_phase and phase_key is None:
        phase_key = "other"
    if phase_key == "other" and not typed_phase:
        phase_key, typed_phase = None, ""
    phase_title = typed_phase if phase_key == "other" else PHASES[phase_key]["label"] if phase_key else DEFAULT_PHASE_TITLE

    goal_text = _clean(answers.goal_text)
    goal_title = ""
    if phase_key and answers.goal and answers.goal != "not_sure":
        found = next(((label, letter) for choice, label, letter in PHASES[phase_key]["goals"] if choice == answers.goal), None)
        if found:
            goal_title, letter = found
        else:
            letter = PHASES[phase_key]["not_sure"]
    elif goal_text:
        # A typed goal goes to the closest plan, which keeps its own title; Coach still echoes their words.
        letter = match_plan(goal_text, phase_key)
    else:
        letter = PHASES[phase_key]["not_sure"] if phase_key else GENERAL_PLAN
    return {"phase_key": phase_key, "phase_title": phase_title[:120], "plan": letter, "goal_title": goal_title[:200]}


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _first_phase(db: Session, user_id: int, resolved: dict, answers: OnboardingAnswers | None = None) -> str:
    """Add the learner's first phase to their life plan (making the plan if needed) and return its id."""
    plan = db.exec(select(LifePlan).where(LifePlan.user_id == user_id)).first()
    document = dict(plan.document or {}) if plan else {}
    phases = [dict(phase) for phase in document.get("phases") or []]
    if phases:
        raise HTTPException(status_code=409, detail={"code": "onboarded", "message": "You already have a phase.", "phase_id": phases[0].get("id")})
    group = PHASES.get(resolved["phase_key"] or "") or {}
    kept = answers if answers is not None and answers.confirmed else None
    month = (kept.starts if kept and kept.starts else None) or datetime.now(UTC).strftime("%Y-%m")
    activities = ([kept.activity] if kept.activity else []) if kept else ([group["activity"]] if group.get("activity") else [])
    phase_id = f"p{uuid4().hex[:12]}"
    phases.append({
        "id": phase_id, "title": _clean(kept.phase_title if kept else None)[:120] or resolved["phase_title"], "kind": group.get("kind", "other"),
        "place": None, "place_label": "", "months": (kept.months if kept and kept.months else None) or 12, "lines": [], "goals": [], "starts": month,
        "after": [], "pass": False, "idea": False, "activities": activities, "living": None, "places": [],
    })
    document = {"version": 1, "lengths": True, "debts": [], "savings": [], "assets": [], "events": [], "policies": [],
                **document, "start": document.get("start") or month, "phases": phases}
    from src.services import experiences

    document = experiences.sync(db, user_id, document)  # what the learner does there is one of their experiences (PL-15)
    if plan is None:
        plan = LifePlan(plan_uuid=f"lifeplan_{uuid4()}", user_id=user_id, document=document, revision=1, creation_date=_now(), update_date=_now())
    else:
        plan.document, plan.revision, plan.update_date = document, plan.revision + 1, _now()
    db.add(plan)
    db.flush()
    return phase_id


def _place(db: Session, user_id: int, phase_id: str, goal_uuid: str) -> None:
    plan = db.exec(select(LifePlan).where(LifePlan.user_id == user_id)).one()
    document = dict(plan.document)
    document["phases"] = [{**phase, "goals": [*(phase.get("goals") or []), goal_uuid]} if phase.get("id") == phase_id else phase
                          for phase in document.get("phases") or []]
    plan.document, plan.revision, plan.update_date = document, plan.revision + 1, _now()
    db.add(plan)


def plan_preview(db: Session, letter: str, goal: Goal | None = None) -> dict | None:
    """The starter plan as onboarding shows it: its title, its first stage's steps and how many stages follow (CH-06)."""
    found = starter_template(db, letter)
    if found is None:
        return None
    template, version = found
    stages = (version.document or {}).get("stages") or []
    first = stages[0] if stages else {}
    return {
        "letter": letter, "template_uuid": template.template_uuid, "title": goal.title if goal else template.title,
        "goal_uuid": goal.goal_uuid if goal else None,
        "stage": {"title": first.get("title") or "", "steps": [{"title": step.get("title") or "", "type": step.get("type") or ""} for step in first.get("steps") or []]},
        "more_stages": max(0, len(stages) - 1),
    }


def preview(db: Session, answers: OnboardingAnswers) -> dict:
    """What the answers lead to, before anything is saved."""
    resolved = resolve(answers)
    return {**resolved, "plan_preview": plan_preview(db, resolved["plan"])}


def finish(db: Session, current_user: PublicUser, answers: OnboardingAnswers) -> dict:
    """Save the answers: the name they go by, their first phase, and the starter plan placed in it (CH-04 to CH-08)."""
    from src.services.goals.issue import issue_goal
    from src.services.portfolio_identity import adopt_display_name

    user_id = int(current_user.id)  # type: ignore[arg-type]
    resolved = resolve(answers)
    phase_id = _first_phase(db, user_id, resolved, answers)
    name = _clean(answers.name)
    if name:
        user = db.get(User, user_id)
        if user is not None:
            adopt_display_name(db, user, name)
    goal = None
    found = starter_template(db, resolved["plan"])
    if found is not None:
        template, version = found
        goal = issue_goal(db, template, version, subject_user_id=user_id, owner_user_id=user_id, org_id=template.org_id,
                          source=GoalSource.TEMPLATE, title=resolved["goal_title"] or None, actor_user_id=user_id)
        # The learner's own goal, from a platform plan: personal, so it shows (and Coach sees it) in every organization they're in.
        goal.org_id = None
        db.add(goal)
        _place(db, user_id, phase_id, goal.goal_uuid)
    from src.services.goals.welcome_step import on_welcomed

    on_welcomed(db, user_id)  # every starter plan's Welcome step is done now, this plan's too
    db.commit()
    return {**resolved, "phase_id": phase_id, "goal_uuid": goal.goal_uuid if goal else None, "plan_preview": plan_preview(db, resolved["plan"], goal)}
