"""C-9 (v0.13.0 review round 1, DEV-349): Launch Ready is removed completely.

The plan and its badge go from the platform organization, the library and Discover; learners lose their
Launch Ready goals and badges, and nothing else on their account changes. The migration runs
``launch_ready_removal.remove_launch_ready``; its dry run only counts.
"""

from datetime import date

from sqlmodel import Session, select

from src.db.badges import BadgeAward
from src.db.goals import Goal, GoalSource, GoalTemplate, GoalTemplateVersion
from src.db.learning import LearningActivity
from src.db.portfolio import Portfolio, ProfileTrait, ProjectItem, TimelineEntry
from src.db.portfolio_records import PortfolioResult
from src.services.goals import goals, issue, launch, starter_plans, templates
from src.services.goals.launch_ready_removal import remove_launch_ready
from src.tests.test_goals import LEARNER, OTHER, _published, _session as _goal_session, _user

ACTIVITY = {"type": "activity", "title": "Welcome", "config": {}}


def _session() -> Session:
    db = _goal_session()
    for model in (ProfileTrait, ProjectItem, TimelineEntry, PortfolioResult):
        model.__table__.create(db.get_bind(), checkfirst=True)
    return db


def _award(db: Session, uuid: str, template: GoalTemplate, goal: Goal | None, user_id: int = LEARNER) -> BadgeAward:
    award = BadgeAward(award_uuid=uuid, template_id=template.id, goal_id=goal.id if goal else None, user_id=user_id, issuing_org_id=1,
                       earned_on=date(2026, 9, 1), achievement={"name": template.title})
    db.add(award)
    db.commit()
    return award


def _world(db: Session) -> dict:
    """Launch Ready as production has it: the system template, a library copy, goals issued both ways and
    badges earned on them, next to a learner's other plans and badges."""
    starter = _published(db, ACTIVITY)
    starter.template_uuid, starter.system_type, starter.title = "program_starter", "starter", "Launch Ready"
    copy = _published(db, ACTIVITY)
    copy.source_template_uuid, copy.title = "program_starter", "Launch Ready (copy)"
    other = _published(db, {"type": "step", "title": "Take the class", "config": {"parts": [{"key": "done", "kind": "check", "label": "Done", "required": True}]}})
    db.add_all([starter, copy, other])
    db.commit()

    def give(template: GoalTemplate, user_id: int, source: GoalSource | str) -> Goal:
        goal = issue.issue_goal(db, template, templates.published_version(db, template), subject_user_id=user_id, owner_user_id=user_id)
        goal.source = source  # type: ignore[assignment]
        db.add(goal)
        db.commit()
        return goal

    own = give(starter, LEARNER, "starter")
    assigned = give(copy, OTHER, GoalSource.ASSIGNMENT)
    kept = give(other, LEARNER, GoalSource.JOINED)
    _award(db, "award_lr", starter, own)
    _award(db, "award_lr_copy", copy, assigned, OTHER)
    _award(db, "award_kept", other, kept)
    db.add(Portfolio(portfolio_uuid="portfolio_2", user_id=LEARNER, slug="maya",
                     theme_settings={"featured_award_uuids": ["award_lr", "award_kept"], "hidden_award_uuids": ["award_lr"], "accent": "teal"}))
    db.commit()
    return {"starter": starter, "copy": copy, "other": other, "kept": kept}


def test_c9_the_dry_run_counts_launch_ready_and_changes_nothing():
    with _session() as db:
        _world(db)
        assert remove_launch_ready(db, dry_run=True) == {"templates": 2, "goals": 2, "badges": 2, "learners": 2}
        assert len(db.exec(select(GoalTemplate)).all()) == 3
        assert len(db.exec(select(Goal)).all()) == 3
        assert len(db.exec(select(BadgeAward)).all()) == 3


def test_c9_no_launch_ready_template_goal_or_badge_remains_and_a_second_run_removes_nothing():
    with _session() as db:
        world = _world(db)
        starter_id, copy_id = world["starter"].id, world["copy"].id
        assert remove_launch_ready(db)["goals"] == 2
        db.commit()
        assert db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == "program_starter")).first() is None
        assert db.exec(select(GoalTemplate).where(GoalTemplate.source_template_uuid == "program_starter")).first() is None
        assert db.exec(select(GoalTemplate).where(GoalTemplate.system_type == "starter")).first() is None
        assert db.exec(select(GoalTemplateVersion).where(GoalTemplateVersion.template_id.in_([starter_id, copy_id]))).all() == []  # type: ignore[union-attr]
        assert db.exec(select(LearningActivity).where(LearningActivity.goal_template_id.in_([starter_id, copy_id]))).all() == []  # type: ignore[union-attr]
        assert db.exec(select(Goal).where(Goal.source == "starter")).all() == []
        assert db.exec(select(Goal).where(Goal.template_id.in_([starter_id, copy_id]))).all() == []  # type: ignore[union-attr]
        assert [award.award_uuid for award in db.exec(select(BadgeAward)).all()] == ["award_kept"]
        assert remove_launch_ready(db) == {"templates": 0, "goals": 0, "badges": 0, "learners": 0}


def test_c9_the_same_learners_other_goals_badges_and_portfolio_are_untouched():
    with _session() as db:
        world = _world(db)
        kept_goal = world["kept"]
        remove_launch_ready(db)
        db.commit()
        assert db.get(GoalTemplate, world["other"].id) is not None
        assert [goal.goal_uuid for goal in db.exec(select(Goal).where(Goal.subject_user_id == LEARNER)).all()] == [kept_goal.goal_uuid]
        assert db.exec(select(BadgeAward).where(BadgeAward.award_uuid == "award_kept")).one().goal_id == kept_goal.id
        portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == LEARNER)).one()
        assert portfolio.theme_settings == {"featured_award_uuids": ["award_kept"], "hidden_award_uuids": [], "accent": "teal"}


def test_c9_a_learner_who_had_launch_ready_sees_no_trace_of_it_in_their_plans():
    with _session() as db:
        _world(db)
        remove_launch_ready(db)
        db.commit()
        titles = [goal["title"] for goal in goals.list_my_goals(db, _user(LEARNER))]
        assert titles and not any("Launch Ready" in title for title in titles)
        assert goals.list_my_goals(db, _user(OTHER)) == []


def test_c9_startup_never_brings_launch_ready_back():
    with _session() as db:
        _world(db)
        remove_launch_ready(db)
        db.commit()
        launch.sync_launch_template(db)
        starter_plans.sync_starter_plans(db)
        assert db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == "program_starter")).first() is None
        assert db.exec(select(GoalTemplate).where(GoalTemplate.system_type == "starter")).first() is None
