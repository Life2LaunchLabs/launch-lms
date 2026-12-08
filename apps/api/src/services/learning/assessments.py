"""Built-in assessments on the activity engine (C-7, DEV-315).

A built-in activity (the interest quiz, the picture sort, the pathway profiler) is an
ordinary activity whose page holds one question block of kind ``assessment``, naming which one in
``content.assessment``. So a plan can hold it as an activity step, and Coach and the builder treat it
like any other activity.

The learner's answers are checked as they're handed in, exactly as the portfolio checks them. When the
run completes, each assessment's answers are taken through the same service the portfolio page uses
(``interest_quiz.take``, ``picture_sort.take``), so the portfolio gets the same result, written the
same way, whichever way the learner took it. Results already in portfolios stay where they are. A
completed run writes once: a run reopened and completed again doesn't write the same answers twice.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.learning import LearningActivity, LearningPage, LearningResponseAttempt, LearningRun
from src.db.users import PublicUser, User
from src.services import interest_quiz, pathway_profiler, picture_sort


@dataclass(frozen=True)
class Assessment:
    title: str
    # The answers as the portfolio takes them, from the answer the player handed in; raises 422 when incomplete.
    check: Callable[[Any], Any]
    take: Callable[[Any, PublicUser, Session], dict]
    # What the player needs to ask it: the quiz's items or the sort's cards.
    material: Callable[[], dict]


def _quiz_answers(answers: Any) -> list[int]:
    items = len(interest_quiz.ITEMS)
    if not isinstance(answers, list) or len(answers) != items or any(not isinstance(value, int) or isinstance(value, bool) or not 0 <= value <= 4 for value in answers):
        raise HTTPException(status_code=422, detail=f"Answer all {items} questions from 0 to 4")
    return answers


def _sort_answers(answers: Any) -> dict[str, int]:
    if not isinstance(answers, dict):
        raise HTTPException(status_code=422, detail="Answer every card")
    picture_sort.score(answers)  # raises 422 naming what's missing
    return answers


ASSESSMENTS: dict[str, Assessment] = {
    "interest_quiz": Assessment("Interest quiz", _quiz_answers, interest_quiz.take, lambda: {"quiz": interest_quiz.quiz()}),
    "picture_sort": Assessment("Picture sort", _sort_answers, picture_sort.take, lambda: {"sort": picture_sort.deck()}),
    # C-8. Its answers never hold what's hard about planning: that's saved privately on its own (PN-81).
    "pathway_profiler": Assessment("Pathway profiler", pathway_profiler.check, pathway_profiler.take, lambda: {"profiler": pathway_profiler.material()}),
}
KINDS = tuple(ASSESSMENTS)


def assessment(key: str | None) -> Assessment:
    found = ASSESSMENTS.get(str(key or ""))
    if not found:
        raise HTTPException(status_code=422, detail=f"Unknown assessment: {key}")
    return found


def page_content(key: str) -> dict:
    """One page that asks the assessment, for a built-in activity (version 2 content)."""
    assessment(key)
    return {"version": 2, "blocks": [{"id": "assessment", "type": "question", "kind": "assessment", "content": {"assessment": key},
                                       "scoring": {"mode": "off", "points": 0}}]}


def is_builtin(pages: list, activity: LearningActivity | None = None) -> bool:
    """Whether an activity is a built-in one (PB-31): generated pages (``settings.builtin``), or an older one whose
    page asks an assessment. Its pages aren't edited in a plan."""
    from src.services.learning import builtin_activities

    if builtin_activities.key_of(activity):
        return True
    return any(block.get("kind") == "assessment" for page in pages for block in ((getattr(page, "content", None) or {}).get("blocks") or []) if isinstance(block, dict))


def grade(question: dict, answer: dict) -> dict:
    """One assessment block's sub-result: the checked answers, kept for the portfolio write at completion."""
    key = (question.get("content") or {}).get("assessment")
    answers = assessment(key).check((answer or {}).get("answers"))
    return {"kind": "assessment", "assessment": key, "answers": answers, "points": 0.0, "max_score": 0.0,
            "is_correct": None, "score": None, "grading_status": "not_required"}


def _blocks(db: Session, activity: LearningActivity) -> list[tuple[LearningPage, dict]]:
    pages = db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id)).all()
    return [(page, block) for page in pages for block in (page.content or {}).get("blocks") or []
            if isinstance(block, dict) and block.get("type") == "question" and block.get("kind") == "assessment"]


def has_assessment(db: Session, activity: LearningActivity) -> bool:
    from src.services.learning import builtin_activities

    return bool(builtin_activities.key_of(activity)) or bool(_blocks(db, activity))


def take_completed(db: Session, run: LearningRun, activity: LearningActivity) -> dict:
    """Write each assessment answered in this run to the learner's portfolio, as the portfolio page does.
    Returns the receipts by block id (the attempt each wrote from), to keep on the run."""
    from src.services.learning import builtin_activities

    receipts = dict((run.data or {}).get("assessment_receipts") or {})
    key = builtin_activities.key_of(activity)
    if key:
        # A built-in activity's answers are spread over its pages: collect them, then take them as the portfolio does.
        found, used = builtin_activities.block_results(db, run)
        stamp = builtin_activities.receipt(used)
        if receipts.get(key) == stamp:
            return receipts
        user = db.get(User, run.user_id)
        if not user:
            raise HTTPException(status_code=404, detail="Learner not found")
        assessment(key).take(builtin_activities.collect(key, found), PublicUser.model_validate(user, from_attributes=True), db)
        return {**receipts, key: stamp}
    blocks = _blocks(db, activity)
    if not blocks:
        return receipts
    user = db.get(User, run.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="Learner not found")
    learner = PublicUser.model_validate(user, from_attributes=True)
    for page, block in blocks:
        block_id = str(block.get("id") or "")
        attempt = db.exec(select(LearningResponseAttempt).where(LearningResponseAttempt.run_id == run.id, LearningResponseAttempt.page_id == page.id)
                          .order_by(LearningResponseAttempt.submitted_at.desc(), LearningResponseAttempt.id.desc())).first()  # type: ignore[attr-defined, union-attr]
        if not attempt or receipts.get(block_id) == attempt.attempt_uuid:
            continue
        result = (attempt.result or {}).get("questions", {}).get(block_id) or attempt.result or {}
        if result.get("kind") != "assessment":
            continue
        assessment(result.get("assessment")).take(result.get("answers"), learner, db)
        receipts[block_id] = attempt.attempt_uuid
    return receipts
