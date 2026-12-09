"""Run context, branching navigation and run serialization."""

from sqlmodel import Session, select
from src.services.portfolio_identity import shown_name
from src.db.learning import (
    LearningActivity,
    LearningPage,
    LearningPageProgress,
    LearningResponseAttempt,
    LearningRun,
    LearningRunRead,
)
from src.db.goals import Goal
from src.db.portfolio import Portfolio, TimelineEntry
from src.db.users import User
from src.services.learning import learner_details
from src.services.learning_sequence import resolve_activity, routes
from src.services.learning_page_convert import (
    find_question_block,
    find_question_blocks,
)


def _question_block(page: LearningPage) -> dict | None:
    return find_question_block(page.content)


def _question_blocks(page: LearningPage) -> list[dict]:
    return find_question_blocks(page.content)


def _flow_context(db_session: Session, run: LearningRun) -> dict:
    from src.db.portfolio import Portfolio, ProjectItem, TimelineEntry

    pages = db_session.exec(
        select(LearningPage).where(LearningPage.activity_id == run.activity_id)
    ).all()
    page_by_id = {page.id: page for page in pages}
    answers: dict = {}
    for attempt in db_session.exec(
        select(LearningResponseAttempt)
        .where(
            LearningResponseAttempt.run_id == run.id,
            LearningResponseAttempt.page_id.in_(set(page_by_id)),
        )  # type: ignore
        .order_by(LearningResponseAttempt.submitted_at.asc())  # type: ignore
    ).all():
        page = page_by_id.get(attempt.page_id)
        if page:
            answers[page.page_uuid] = {
                "answer": attempt.answer,
                "result": attempt.result,
            }
    # The button a learner pressed to leave a page is part of its answer, so
    # flows can branch on "<page_uuid>.button".
    for progress in db_session.exec(
        select(LearningPageProgress).where(
            LearningPageProgress.run_id == run.id,
            LearningPageProgress.page_id.in_(set(page_by_id)),  # type: ignore[union-attr]
            LearningPageProgress.complete == True,  # noqa: E712
        )
    ).all():
        button = (progress.data or {}).get("button")
        if button and page_by_id.get(progress.page_id):
            answers.setdefault(page_by_id[progress.page_id].page_uuid, {})["button"] = button
    facts = {
        "has_project": False,
        "has_timeline": False,
        "project_count": 0,
        "timeline_count": 0,
        "readiness_blockers": [],
    }
    portfolio = None
    if run.user_id:
        portfolio = db_session.exec(
            select(Portfolio).where(Portfolio.user_id == run.user_id)
        ).first()
        if portfolio:
            facts["project_count"] = len(
                db_session.exec(
                    select(ProjectItem).where(
                        ProjectItem.portfolio_id == portfolio.id,
                        ProjectItem.status != "archived",
                    )
                ).all()
            )
            facts["timeline_count"] = len(
                db_session.exec(
                    select(TimelineEntry).where(
                        TimelineEntry.portfolio_id == portfolio.id,
                        TimelineEntry.status != "archived",
                    )
                ).all()
            )
            facts["has_project"], facts["has_timeline"] = (
                facts["project_count"] > 0,
                facts["timeline_count"] > 0,
            )
    from src.services.learning import builtin_activities

    activity = db_session.get(LearningActivity, run.activity_id)
    if builtin_activities.key_of(activity) == builtin_activities.PATHWAY:
        facts[builtin_activities.TIE_FACT] = builtin_activities.tie(builtin_activities.results_from_context(answers))
    data = run.data or {}
    variables = dict(data.get("variables") or {})
    if run.user_id:
        user = db_session.get(User, run.user_id)
        if user:
            variables.update(
                {
                    "user.username": user.username,
                    "user.email": user.email,
                    "user.email_verified": user.email_verified,
                    "user.first_name": user.first_name,
                    "user.last_name": user.last_name,
                    "user.bio": user.bio,
                    "user.avatar_image": user.avatar_image,
                }
            )
            details = user.details if isinstance(user.details, dict) else {}

            def add_nested(prefix: str, value) -> None:
                if isinstance(value, dict):
                    for nested_key, nested_value in value.items():
                        add_nested(f"{prefix}.{nested_key}", nested_value)
                else:
                    variables[prefix] = value

            add_nested("user.details.variables", details.get("variables") or {})
            add_nested("user.details.onboarding", details.get("onboarding") or {})
            if portfolio:
                for key in ("display_name", "headline", "short_bio", "location_label"):
                    variables[f"user.portfolio.{key}"] = getattr(portfolio, key, None)
    return {
        "answers": answers,
        "variables": variables,
        "facts": facts,
        "context": {
            "mode": data.get("mode") or "create",
            "bindings": data.get("bindings") or {},
        },
        "bindings": data.get("bindings") or {},
    }


def _resolved_activity_flow(db_session: Session, run: LearningRun):
    """The run's route through the activity's sequence (an older flow is converted on the way),
    or None when the pages simply run in order."""
    activity = db_session.get(LearningActivity, run.activity_id)
    if not activity or not routes(activity.settings):
        return None
    pages = sorted(_run_pages(db_session, run), key=lambda page: (page.order, page.id or 0))
    return resolve_activity(
        activity.settings,
        [{"page_uuid": page.page_uuid, "content": page.content} for page in pages],
        _flow_context(db_session, run),
    )


def _run_pages(db_session: Session, run: LearningRun) -> list[LearningPage]:
    return list(db_session.exec(select(LearningPage).where(LearningPage.activity_id == run.activity_id)).all())


def _run_navigation(db_session: Session, run: LearningRun) -> dict:
    """The server-side route through the run's activity.

    Players render ``path`` and move to ``current_page_uuid``; they never
    resolve flows themselves. A route exists before the learner opens the
    activity, so the first page can already depend on learner variables.
    """
    pages = _run_pages(db_session, run)
    completed = {
        item.page_id
        for item in db_session.exec(
            select(LearningPageProgress).where(
                LearningPageProgress.run_id == run.id,
                LearningPageProgress.complete == True,  # noqa: E712
            )
        ).all()
    }
    resolved = _resolved_activity_flow(db_session, run)
    done = {page.page_uuid for page in pages if page.id in completed}
    path = list(resolved.page_uuids) if resolved else [page.page_uuid for page in sorted(pages, key=lambda page: page.order)]
    return {
        "activity_id": run.activity_id,
        "path": path,
        "current_page_uuid": next((uuid for uuid in path if uuid not in done), None),
        "terminal_reachable": bool(resolved.terminal) if resolved else True,
        "condition_trace": resolved.trace if resolved else [],
        "completed": len([uuid for uuid in path if uuid in done]),
        "total": len(path),
        # Score/pass result once every required page on the route is done.
        "result": (run.data or {}).get("completion_result"),
    }


def _block_scoring(page: LearningPage, question: dict) -> dict:
    scoring = question.get("scoring")
    return scoring if isinstance(scoring, dict) else {}


def _block_completion(page: LearningPage, question: dict) -> dict:
    completion = question.get("completion")
    return completion if isinstance(completion, dict) else {}


def _serialize_run(db_session: Session, run: LearningRun) -> LearningRunRead:
    progress = _run_pages(db_session, run)
    progress_by_page = {
        item.page_id: item
        for item in db_session.exec(
            select(LearningPageProgress).where(LearningPageProgress.run_id == run.id)
        ).all()
    }
    attempts = db_session.exec(
        select(LearningResponseAttempt).where(LearningResponseAttempt.run_id == run.id)
    ).all()
    navigation = _run_navigation(db_session, run)
    render_context = {"answers": {}, "variables": {}}
    page_by_id = {page.id: page for page in progress}
    for attempt in sorted(attempts, key=lambda item: item.submitted_at):
        attempt_page = page_by_id.get(attempt.page_id)
        if attempt_page:
            render_context["answers"][attempt_page.page_uuid] = {
                "answer": attempt.answer or {},
                "result": attempt.result or {},
            }
    if run.user_id:
        user = db_session.get(User, run.user_id)
        if user:
            render_context["variables"] = {
                "user.first_name": user.first_name or "",
                "user.last_name": user.last_name or "",
                "user.avatar_image": user.avatar_image or "",
                # Before a portfolio exists, the name field starts from the learner's own name.
                "user.portfolio.display_name": shown_name(user),
            }
            portfolio = db_session.exec(
                select(Portfolio).where(Portfolio.user_id == user.id)
            ).first()
            if portfolio:
                render_context["variables"].update(
                    {
                        "user.portfolio.display_name": portfolio.display_name or shown_name(user),
                        "user.portfolio.headline": portfolio.headline or "",
                        "user.portfolio.short_bio": portfolio.short_bio or "",
                        "user.portfolio.location_label": portfolio.location_label or "",
                    }
                )
                render_context["variables"].update(learner_details.traits(db_session, int(user.id)))  # type: ignore[arg-type]
                timelines = db_session.exec(
                    select(TimelineEntry)
                    .where(TimelineEntry.portfolio_id == portfolio.id)
                    .order_by(
                        TimelineEntry.is_current.desc(), TimelineEntry.start_date.desc()
                    )  # type: ignore
                ).all()
                render_context["variables"]["portfolio.timeline_options"] = [
                    {"value": item.timeline_uuid, "label": item.title}
                    for item in timelines
                ]
            render_context["variables"].update(learner_details.detail_variables(db_session, run.org_id, user))
            # Dynamic option collections use the same {value,label,...} contract as
            # timeline_options, so standard question blocks can consume new domain
            # lists without adding one-off response shapes.
            from src.services.goals import plan_joining

            cards = plan_joining._cards(db_session, plan_joining.offers(db_session), int(user.id))
            options: dict[str, dict] = {}
            for card in cards:
                if card["state"] in ("none", "requested"):
                    options.setdefault(card["template_uuid"], card)
            render_context["variables"]["learning.available_plan_options"] = [
                {
                    "value": card["template_uuid"],
                    "label": card["title"],
                    "description": card["description"],
                    "image": card["thumbnail_image"] or (card["badge"] or {}).get("image_url") or "",
                }
                for card in options.values()
            ][:6]
    from src.services.learning import builtin_activities

    builtin = builtin_activities.key_of(db_session.get(LearningActivity, run.activity_id))
    if builtin:
        # A built-in activity's last page shows the result its answers make, scored as the portfolio scores it.
        render_context["variables"][builtin_activities.RESULT_VARIABLE] = builtin_activities.preview(
            builtin, builtin_activities.results_from_context(render_context["answers"]))
    if run.goal_id:
        # Activities run inside a goal can show it: its title, why and numbers so far.
        from src.services.goals.story import goal_variables

        goal = db_session.get(Goal, run.goal_id)
        if goal:
            render_context["variables"].update(goal_variables(db_session, goal))
    return LearningRunRead(
        id=run.id or 0,
        run_uuid=run.run_uuid,
        activity_id=run.activity_id,
        org_id=run.org_id,
        issuing_org_id=run.issuing_org_id,
        goal_id=run.goal_id,
        goal_step_id=run.goal_step_id,
        user_id=run.user_id,
        status=run.status,
        started_at=run.started_at,
        completed_at=run.completed_at,
        page_progress=[
            {
                "page_uuid": page.page_uuid,
                "complete": bool(
                    progress_by_page.get(page.id or 0)
                    and progress_by_page[page.id or 0].complete
                ),
                "data": progress_by_page.get(page.id or 0).data
                if progress_by_page.get(page.id or 0)
                else {},
            }
            for page in progress
        ],
        attempts=[
            {
                **attempt.model_dump(),
                "page_uuid": page_by_id.get(attempt.page_id).page_uuid
                if page_by_id.get(attempt.page_id)
                else None,
            }
            for attempt in attempts
        ],
        navigation=navigation,
        render_context=render_context,
    )
