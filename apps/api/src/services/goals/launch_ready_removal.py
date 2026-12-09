"""Removing Launch Ready completely (C-9, DEV-349, v0.13.0 review round 1).

Launch Ready was every learner's first goal (template ``program_starter``, ``system_type`` "starter")
until C-5 stopped handing it out and hid it. The Product lead asked to get rid of it: the plan and its
badge go from the platform organization, the library and Discover, and learners lose their Launch Ready
goals and badges. Nothing else on a learner's account changes.

Launch Ready means, as C-5 had it: the template itself, a library copy made from it, every goal the
starter issued (source "starter") and every goal issued from one of those templates, and every badge
award earned on one of those templates or goals.

The migration ``c9d3e7a1f5b2`` runs ``remove_launch_ready``; see the counts first with
``uv run python scripts/remove_launch_ready.py --dry-run``. Running it again removes nothing more.
"""

from __future__ import annotations

from sqlalchemy import delete, or_, update
from sqlmodel import Session, col, select

from src.db.badges import BadgeAward
from src.db.goal_sharing import PlanCollaborator
from src.db.goals import Goal, GoalAssignment, GoalStep, GoalTemplate, GoalTemplateVersion
from src.db.learning import LearningActivity, LearningRun
from src.db.portfolio import Portfolio

TEMPLATE_UUID = "program_starter"
SYSTEM_TYPE = "starter"
GOAL_SOURCE = "starter"
# Where a portfolio remembers badges by award: featured first, and the ones kept off the public page.
PORTFOLIO_AWARD_LISTS = ("featured_award_uuids", "hidden_award_uuids")


def template_ids(db: Session) -> list[int]:
    return [int(i) for i in db.exec(select(GoalTemplate.id).where(or_(
        GoalTemplate.system_type == SYSTEM_TYPE,
        GoalTemplate.template_uuid == TEMPLATE_UUID,
        GoalTemplate.source_template_uuid == TEMPLATE_UUID,  # type: ignore[arg-type]
    ))).all()]


def goal_ids(db: Session, templates: list[int]) -> list[int]:
    found = or_(Goal.source == GOAL_SOURCE, col(Goal.template_id).in_(templates)) if templates else Goal.source == GOAL_SOURCE
    return [int(i) for i in db.exec(select(Goal.id).where(found)).all()]


def awards(db: Session, templates: list[int], goals: list[int]) -> list[BadgeAward]:
    if not templates and not goals:
        return []
    return list(db.exec(select(BadgeAward).where(or_(col(BadgeAward.template_id).in_(templates), col(BadgeAward.goal_id).in_(goals)))).all())


def remove_launch_ready(db: Session, dry_run: bool = False) -> dict:
    """Counts of the Launch Ready templates, goals and badges, and with ``dry_run`` off, removes them.
    Doesn't commit: the caller (the migration, or the script) owns the transaction."""
    templates = template_ids(db)
    goals = goal_ids(db, templates)
    earned = awards(db, templates, goals)
    learners = {int(i) for i in db.exec(select(Goal.subject_user_id).where(col(Goal.id).in_(goals))).all() if i} if goals else set()
    learners |= {award.user_id for award in earned}
    summary = {"templates": len(templates), "goals": len(goals), "badges": len(earned), "learners": len(learners)}
    if dry_run or not (templates or goals or earned):
        return summary

    award_uuids = {award.award_uuid for award in earned}
    for portfolio in db.exec(select(Portfolio).where(col(Portfolio.user_id).in_({award.user_id for award in earned}))).all():
        settings = dict(portfolio.theme_settings or {})
        kept = {key: [uuid for uuid in settings.get(key) or [] if uuid not in award_uuids] for key in PORTFOLIO_AWARD_LISTS if key in settings}
        if any(kept[key] != settings[key] for key in kept):
            portfolio.theme_settings = {**settings, **kept}
            db.add(portfolio)
    if earned:
        db.exec(delete(BadgeAward).where(col(BadgeAward.id).in_([award.id for award in earned])))  # type: ignore[call-overload]
    if goals:
        # A collaborator's role blocks deleting the role with its goal (RESTRICT), so collaborators go first.
        db.exec(delete(PlanCollaborator).where(col(PlanCollaborator.goal_id).in_(goals)))  # type: ignore[call-overload]
        db.exec(delete(LearningRun).where(col(LearningRun.goal_id).in_(goals)))  # type: ignore[call-overload]
        db.exec(delete(GoalStep).where(col(GoalStep.goal_id).in_(goals)))  # type: ignore[call-overload]
        db.exec(delete(Goal).where(col(Goal.id).in_(goals)))  # type: ignore[call-overload]
    if templates:
        # An assignment holds its version (RESTRICT), so assignments go before the templates and their versions.
        db.exec(delete(GoalAssignment).where(col(GoalAssignment.template_id).in_(templates)))  # type: ignore[call-overload]
        # A Complete… step elsewhere that named Launch Ready no longer names a plan.
        db.exec(update(GoalStep).where(col(GoalStep.badge_template_id).in_(templates)).values(badge_template_id=None))  # type: ignore[call-overload]
        activities = select(LearningActivity.id).where(col(LearningActivity.goal_template_id).in_(templates))
        db.exec(delete(LearningRun).where(col(LearningRun.activity_id).in_(activities)))  # type: ignore[call-overload]
        db.exec(update(LearningActivity).where(col(LearningActivity.frozen_from_id).in_(activities)).values(frozen_from_id=None))  # type: ignore[call-overload]
        db.exec(delete(LearningActivity).where(col(LearningActivity.goal_template_id).in_(templates)))  # type: ignore[call-overload]
        db.exec(delete(GoalTemplateVersion).where(col(GoalTemplateVersion.template_id).in_(templates)))  # type: ignore[call-overload]
        db.exec(delete(GoalTemplate).where(col(GoalTemplate.id).in_(templates)))  # type: ignore[call-overload]
    db.flush()
    return summary
