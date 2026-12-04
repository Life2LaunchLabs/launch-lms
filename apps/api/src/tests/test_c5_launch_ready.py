"""C-5 (v0.13.0): Launch Ready stops being given to new learners; learners who already have it keep it.

Onboarding with Coach (GS-1) hands a new learner a starter plan instead. These tests prove no path
still issues Launch Ready to someone who doesn't have it: signing up, an organization assigning its
template, and an old Launch Ready assignment reaching someone newly added to its group.
"""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.goal_templates import GoalAssignmentRequest
from src.db.goals import Goal, GoalAssignment, GoalSource, GoalTemplateVersion
from src.db.usergroups import UserGroup
from src.db.usergroup_user import UserGroupUser
from src.services.goals import assignments, retired, starter
from src.tests.test_goal_starter import _session
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _user

NOW = "2026-12-04T00:00:00"


def _launch_ready_goals(db, user_id: int) -> list[Goal]:
    return [goal for goal in db.exec(select(Goal).where(Goal.subject_user_id == user_id)).all()
            if db.exec(select(Goal.id).where(Goal.id == goal.id, retired.is_retired())).first()]


def test_c5_an_organization_cant_assign_launch_ready_to_a_learner():
    with _session() as db:
        template = starter.sync_starter_template(db)  # lives in the owner organization (org 1), where ADMIN is an admin
        for payload in (GoalAssignmentRequest(user_id=LEARNER), GoalAssignmentRequest(usergroup_id=1)):
            with pytest.raises(HTTPException) as refused:
                assignments.assign(db, _user(ADMIN), 1, template.template_uuid, payload)
            assert refused.value.status_code == 409 and refused.value.detail["code"] == "retired"
        assert db.exec(select(GoalAssignment)).all() == []
        assert _launch_ready_goals(db, LEARNER) == [] and _launch_ready_goals(db, OTHER) == []


def test_c5_an_old_launch_ready_assignment_reaches_nobody_new():
    with _session() as db:
        template = starter.sync_starter_template(db)
        db.add(UserGroup(id=2, org_id=1, usergroup_uuid="usergroup_2", name="Spring", description="", creation_date=NOW, update_date=NOW))
        db.add(GoalAssignment(assignment_uuid="goal_assignment_old", org_id=1, template_id=template.id, version_id=template.published_version_id,
                              usergroup_id=2, created_by_user_id=ADMIN, owner_user_id=ADMIN, creation_date=NOW, update_date=NOW))
        db.add(UserGroupUser(usergroup_id=2, user_id=LEARNER, org_id=1, creation_date=NOW, update_date=NOW))
        db.commit()
        group = db.get(UserGroup, 2)

        assert assignments.sync_group_members(db, group, [LEARNER]) == []
        assert _launch_ready_goals(db, LEARNER) == []


def test_c5_learners_who_already_have_launch_ready_keep_it():
    from src.services.goals.issue import issue_goal

    with _session() as db:
        template = starter.sync_starter_template(db)
        version = db.get(GoalTemplateVersion, template.published_version_id)
        had = issue_goal(db, template, version, subject_user_id=LEARNER, org_id=1, source=GoalSource.ASSIGNMENT)
        db.commit()

        starter.sync_starter_template(db)  # every release syncs the template again
        with pytest.raises(HTTPException):
            assignments.assign(db, _user(ADMIN), 1, template.template_uuid, GoalAssignmentRequest(usergroup_id=1))

        assert [goal.goal_uuid for goal in _launch_ready_goals(db, LEARNER)] == [had.goal_uuid]


def test_c5_ordinary_plans_are_still_assigned():
    from src.services.goals import templates

    with _session() as db:
        starter.sync_starter_template(db)
        created = templates.create_template(db, _user(ADMIN), 1, {"template": {"title": "Senior year"}, "stages": [
            {"key": "now", "title": "Now", "steps": [{"key": "essay", "type": "task", "title": "Essay"}]}]})
        templates.publish(db, _user(ADMIN), 1, created["template_uuid"], "First")
        assignments.assign(db, _user(ADMIN), 1, created["template_uuid"], GoalAssignmentRequest(user_id=LEARNER))
        assert [goal.title for goal in db.exec(select(Goal).where(Goal.subject_user_id == LEARNER)).all()] == ["Senior year"]
