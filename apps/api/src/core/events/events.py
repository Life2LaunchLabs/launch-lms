import logging
from collections.abc import Callable

from config.config import LaunchLMSConfig, get_launchlms_config
from fastapi import FastAPI
from src.core.events.autoinstall import auto_install
from src.core.events.content import check_content_directory
from src.core.events.database import close_database, connect_to_db
from src.core.events.logs import create_logs_dir

logger = logging.getLogger(__name__)


def startup_app(app: FastAPI) -> Callable:
    async def start_app() -> None:
        # Get Launch LMS Config
        launchlms_config: LaunchLMSConfig = get_launchlms_config()
        app.launchlms_config = launchlms_config  # type: ignore

        # Connect to database
        await connect_to_db(app)

        # Create logs directory
        await create_logs_dir()

        # Create content directory
        await check_content_directory()

        # Check if auto-installation is needed
        auto_install()


        import asyncio
        from src.core.events.database import engine
        from src.services.goals.starter import sync_starter_template_on_startup
        sync_starter_template_on_startup(engine)
        from src.services.goals.launch import sync_launch_template_on_startup
        sync_launch_template_on_startup(engine)
        from src.services.goals.starter_plans import sync_starter_plans_on_startup
        sync_starter_plans_on_startup(engine)
        from src.services.learning.page_templates import ensure_plan_on_startup
        ensure_plan_on_startup(engine)
        from src.services.demo.worker import run_cleanup, run_preparation, run_recapture
        app.state.demo_cleanup = asyncio.create_task(run_cleanup(engine))
        app.state.demo_preparation = asyncio.create_task(run_preparation(engine))
        app.state.demo_recapture = asyncio.create_task(run_recapture(engine))
        # Writes down why, should the loop or the thread pool stop moving (see the module).
        from src.core.stall_watchdog import start as watch_for_stalls
        await watch_for_stalls(engine)
        from src.services.insights.rules import run_forever as run_capture_rules
        app.state.insight_capture_rules = asyncio.create_task(run_capture_rules(engine))
        from src.services.notifications.outbox import run_forever as send_notifications
        app.state.notification_worker = asyncio.create_task(send_notifications(engine))
        from src.services.canvas.grades import run_forever as send_canvas_grades
        app.state.canvas_grades = asyncio.create_task(send_canvas_grades(engine))
        from src.services.portfolio_held_imports import run_forever as clear_held_imports
        app.state.held_imports_cleanup = asyncio.create_task(clear_held_imports(engine))
        from src.services.coach.retention import run_forever as apply_coach_retention
        app.state.coach_retention = asyncio.create_task(apply_coach_retention(engine))

        # Former EE startup work has either been folded into core startup
        # or intentionally disabled until a native rebuild lands.

    return start_app


def shutdown_app(app: FastAPI) -> Callable:
    async def close_app() -> None:
        import asyncio
        for name in ('demo_cleanup', 'demo_preparation', 'demo_recapture', 'insight_capture_rules', 'notification_worker', 'canvas_grades', 'held_imports_cleanup', 'coach_retention'):
            task = getattr(app.state, name, None)
            if task:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass
        await close_database(app)

    return close_app
