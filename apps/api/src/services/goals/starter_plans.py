"""The 16 starter plans (C-6, DEV-314): the plan a new learner's onboarding goal choice drops into their phase.

Written as on the v0.13.0 starter plans page. They live in the platform's owner organization with fixed template
uuids ``starter_plan_a`` … ``starter_plan_p`` (one letter per plan on that page), which onboarding looks up
(PN-70, PN-71). Each is two stages, opens with Welcome (the sign-up chat with Coach, already done for anyone who
had it, Henry 2026-12-08) and then the pathway profiler, ends on its last real step (What's next was dropped in review
round 1, Product lead 2026-12-09), sets no due dates, and uses only the PN-75 finish-elsewhere targets (PN-73 to PN-76).

They're seeded once as drafts, on startup, when missing. After that they're ordinary plans the platform admins
edit and publish (PN-77): a sync never rewrites one, and nothing publishes them until the Product lead asks. The one
exceptions touch only drafts never published, once each: a sync puts Welcome first in a draft made before it existed
(``WELCOME_ADDED``), and takes the old What's next placeholder out of a draft seeded with it (``WHATS_NEXT_DROPPED``).
A starter plan published before those changes (unstable, 2026-12-08) gets one new version with Welcome first
(``WELCOME_NOTE``, DEV-289) and without What's next (``WHATS_NEXT_NOTE``, DEV-314), each once, unless it is assigned
or an admin's open draft holds edits of their own. Learners who already have the plan keep their version (PN-77).
"""

from __future__ import annotations

import logging
from copy import deepcopy

from sqlmodel import Session, col, select

from src.db.goals import GoalTemplate

logger = logging.getLogger(__name__)

UUID_PREFIX = "starter_plan_"
DISCOVER = "/discover"


# Building blocks ---------------------------------------------------------------------

def _text(label: str, required: bool = True, key: str = "answer") -> dict:
    return {"key": key, "kind": "text", "label": label, "required": required}


def _check(label: str, required: bool = True, key: str = "done") -> dict:
    return {"key": key, "kind": "check", "label": label, "required": required}


def _photo(label: str = "Photos", required: bool = False, key: str = "photos") -> dict:
    return {"key": key, "kind": "photo", "label": label, "required": required}


def _file(label: str, required: bool = True, key: str = "file", accepts: list[str] | None = None) -> dict:
    return {"key": key, "kind": "file", "label": label, "required": required, "accepts": accepts or ["document", "image"]}


def _date(label: str) -> dict:
    # Always optional: a starter plan sets no due dates for the learner (PN-73).
    return {"key": "due", "kind": "date", "label": label, "required": False}


def _look(title: str, path: str) -> dict:
    return {"kind": "link", "title": title, "url": path}


def _step(key: str, title: str, description: str, parts: list[dict], look_at: list[dict] | None = None, outcome: str | None = None) -> dict:
    config: dict = {"parts": parts}
    if look_at:
        config["look_at"] = look_at
    if outcome:
        config["outcome"] = {"kind": outcome}
    return {"key": key, "type": "step", "title": title, "description": description, "config": config}


def _elsewhere(key: str, title: str, description: str, target: str, count: int = 1, coach_note: str = "") -> dict:
    """A finish-elsewhere step (PB-32 to PB-39), only with the PN-75 targets."""
    assert target in ("resources", "next_phase", "budget")
    return {"key": key, "type": "complete", "title": title, "description": description,
            "config": {"kind": "phase", "target": target, "count": count, "only_new": False, "coach_note": coach_note}}


WELCOME_ADDED = "welcome_added"


def _welcome() -> dict:
    return {"key": "welcome", "type": "activity", "title": "Welcome",
            "description": "Meet Coach: what to call you, where you are in life and what's on your mind. Done if you did it when you signed up.",
            "config": {"builtin": "welcome"}}


def _has_welcome(document: dict) -> bool:
    return any(step.get("type") == "activity" and (step.get("config") or {}).get("builtin") == "welcome"
               for stage in document.get("stages") or [] for step in stage.get("steps") or [])


def _with_welcome(document: dict) -> dict:
    """The document with Welcome as the very first step, unless it has one."""
    if _has_welcome(document) or not document.get("stages"):
        return document
    stages = [dict(stage) for stage in document["stages"]]
    stages[0]["steps"] = [_welcome(), *(stages[0].get("steps") or [])]
    return {**document, "stages": stages}


def _profiler() -> dict:
    return {"key": "pathway", "type": "activity", "title": "Pathway profiler",
            "description": "About 5 minutes rating activity cards and a few quick picks. Finishing it opens your portfolio at What I'm like, with the new result marked.",
            "config": {"builtin": "pathway_profiler"}}


WHATS_NEXT_DROPPED = "whats_next_dropped"
WHATS_NEXT_NOTE = "What's next removed (DEV-314)"  # Also marks it done: never twice for one plan.
WELCOME_NOTE = "Welcome added (DEV-289)"  # Same: an admin who later takes Welcome out keeps it out.
WHATS_NEXT_KEY = "whats_next"  # The placeholder last step the first seed had (DEV-314 review round 1).


def _without_whats_next(document: dict) -> dict:
    """The document without the old What's next placeholder step."""
    stages = [{**stage, "steps": [step for step in stage.get("steps") or [] if step.get("key") != WHATS_NEXT_KEY]}
              for stage in document.get("stages") or []]
    return {**document, "stages": stages}


def _has_whats_next(document: dict) -> bool:
    return any(step.get("key") == WHATS_NEXT_KEY for stage in document.get("stages") or [] for step in stage.get("steps") or [])


def _plan(letter: str, title: str, description: str, icon: str, stages: list[tuple[str, list[dict]]]) -> dict:
    keyed = [{"key": f"stage_{index + 1}", "title": name, "steps": steps} for index, (name, steps) in enumerate(stages)]
    document = {"template": {"title": title, "description": description, "instructions": "", "step_order": "any"}, "stages": keyed}
    return {"letter": letter, "icon": icon, "document": _with_welcome(document)}


def _careers(title: str) -> list[dict]:
    return [_look(title, f"{DISCOVER}/careers")]


def _resources(title: str, query: str = "") -> list[dict]:
    return [_look(title, f"{DISCOVER}/resources" + (f"?q={query.replace(' ', '+')}" if query else ""))]


def _talk() -> str:
    return "Ask Coach how to start if you're stuck."


# The plans, as on the starter plans page --------------------------------------------

def plans() -> list[dict]:
    p = _profiler
    return [
        _plan("a", "Find what you're into", "Notice what you like, check it against careers, and try one thing.", "compass", [
            ("Notice what you like", [p(), _step("careers", "Look at careers that match", "Opens Discover › Careers, already matched to your pathway. Save any that look fun.",
                                                  [_text("One career that surprised you, and why")], _careers("Careers that match your pathway"))]),
            ("Try one thing", [_step("try", "Try it for an hour", "Pick one thing you're into and try it: a how-to video, a club, asking someone who does it.",
                                     [_text("How it went"), _photo()], outcome="project"),
                               _elsewhere("save_two", "Save two things to learn more", "Go to Discover on your interest and save two videos or articles to this phase.", "resources", 2, _talk())]),
        ]),
        _plan("b", "Get ready for high school", "Know what's coming, pick something to try, and walk in ready.", "book", [
            ("Know what's coming", [p(), _step("clubs", "Find clubs and classes", "Look up your high school's clubs, sports and electives (Discover › Schools or the school's site).",
                                               [_text("Two things you want to try")], _resources("Schools in Discover", "high school")),
                                    _step("ask", "Ask someone who's been there", "An older sibling, cousin, neighbor or student.", [_text("The best tip they gave you")])]),
            ("Walk in ready", [_step("first_week", "Get the first week sorted", "The basics, so day one isn't a surprise.",
                                     [_check("I know my schedule", key="schedule"), _check("I know how I'm getting there", key="getting_there"), _check("I signed up for one thing", False, key="signed_up")]),
                               _step("proud", "Show something you're proud of", "Something from middle school: art, a project, an award, a team photo.",
                                     [_file("Photos or files", accepts=["document", "image", "video"]), _text("A few words about it", False)], outcome="project")]),
        ]),
        _plan("c", "Get on track in school", "See where you are, pick one class, and set up a plan that sticks.", "flag", [
            ("See where you are", [p(), _step("grades", "Check your grades", "Look at your grades or progress report. High school and college: check credits left to graduate too.",
                                              [_file("Your grades or progress report (saved privately to your uploads)", False), _text("The one class to focus on")]),
                                   _elsewhere("study_tool", "Find one study tool", "Go to Discover on study skills and save one that looks useful.", "resources", 1, _talk())]),
            ("Make a plan", [_step("study_time", "Set a study time", "Same time and place each week.", [_text("When and where"), _date("Your first session")]),
                             _step("help", "Ask for help", "Talk to the teacher, an advisor or a tutor about the class you picked.", [_check("I asked"), _text("What they said", False)])]),
        ]),
        _plan("d", "Make something I'm proud of", "Pick a thing to make, make a first version, and show it.", "palette", [
            ("Pick it", [p(), _step("how_to", "Find a how-to", "Opens Discover on your kind of making. Save one video or guide.", [_text("What you'll make")], _resources("How-tos in Discover")),
                         _step("gather", "Gather what you need", "Supplies, an app, a space, a helper.", [_check("I have what I need")])]),
            ("Make it", [_step("first_version", "Make a first version", "Doesn't have to be good. Just done.", [_file("Photos or video", accepts=["image", "video"])]),
                         _step("show", "Show it off", "Finish it, or call version one finished.",
                               [_text("What you'd do differently next time"), _file("Photos or video", False, accepts=["image", "video"])], outcome="project")]),
        ]),
        _plan("e", "Earn my own money", "Pick a way to earn, get a grown-up's OK, and do your first job.", "wallet", [
            ("Pick a way", [p(), _step("ok", "Ask a parent or guardian", "Tell them your idea before you start.", [_check("A grown-up said OK")]),
                            _step("price", "Set a price", "Opens Discover on money basics. See what others charge.", [_text("What you'll charge")], _resources("Money basics in Discover", "money basics"))]),
            ("Do it", [_step("tell", "Tell people", "Family, neighbors, a flyer.", [_text("Who you told"), _photo("Photo of your flyer")]),
                       _step("first_job", "Do your first job", "Do it, get paid.", [_text("What you earned and what you learned"), _photo("Photo")], outcome="experience")]),
        ]),
        _plan("f", "Figure out what's next", "Look at what pulls you, find careers that fit, and sketch your next phase.", "compass", [
            ("Look around", [p(), _step("careers", "Save three careers that fit", "Opens Discover › Careers matched to your pathway, or Career swipe.",
                                        [_text("The one you'd try first")], _careers("Careers that fit your pathway"))]),
            ("Sketch it", [_elsewhere("next_phase", "Add your next phase", "Go to your roadmap and add your next phase: school, training, work or a gap year.", "next_phase", 1,
                                      "Ask Coach how to start if you're not sure which."),
                           _step("talk", "Talk it over with someone", "A parent, counselor, boss or friend.", [_text("What they said")])]),
        ]),
        _plan("g", "Get into college or training", "Find schools or programs that fit, check what they ask for, and start an application.", "graduation", [
            ("Find fits", [p(), _step("schools", "Save three schools or programs", "Opens Discover › Schools. Save three to this phase.", [_text("Your top pick and why")], _resources("Schools in Discover", "schools")),
                           _step("requirements", "Check what they ask for", "Deadlines, tests, transcripts, essays.", [_text("What your top pick asks for"), _date("Its deadline")])]),
            ("Start applying", [_step("story", "Write your story", "A short personal statement you can reuse.", [_text("Your personal statement"), _file("File", False)]),
                                _step("start_one", "Start one application", "Make the account, fill in the first part.", [_check("I started it")])]),
        ]),
        _plan("h", "Pay for school", "Find the real cost, learn how aid works, and apply for money.", "wallet", [
            ("Know the cost", [p(), _step("cost", "Look up the real cost", "Opens Discover › Schools: the price after typical aid at the schools you saved.",
                                          [_text("Cost per year at your top pick")], _resources("Schools in Discover", "schools")),
                               _step("aid", "Learn how aid works", "Opens Discover › Paying for school (the FAFSA and grants).", [], _resources("Paying for school in Discover", "paying for school"))]),
            ("Go get money", [_step("scholarships", "Find two scholarships", "From Discover or your school.", [_text("Names and deadlines"), _date("The first deadline")]),
                              _step("apply", "Apply to one", "Send it in.", [_file("What you sent"), _text("A note about it", False)])]),
        ]),
        _plan("i", "Get a job", "Put what you've done on paper, aim at real jobs, and apply.", "briefcase", [
            ("Get ready", [p(), _step("experience", "Add an experience", "Something you've done: a job, volunteering, a team, caring for family.",
                                      [_text("What you did and what you got good at")], outcome="experience"),
                           _step("resume", "Make your resume", "Build it from your portfolio, or upload one you have.", [_file("Your resume", accepts=["document"])], [_look("Your resume", "/portfolio/resume")])]),
            ("Apply", [_step("jobs", "Save three jobs to aim at", "Opens Discover › Work and jobs, and careers near you.", [_text("The three, and why")], _resources("Work and jobs in Discover", "jobs")),
                       _step("apply", "Apply to three", "Online or in person.", [_text("Where you applied"), _file("Files", False)])]),
        ]),
        _plan("j", "Explore a trade", "Compare trades, see a real day, and find a program near you.", "home", [
            ("Look into it", [p(), _step("compare", "Compare two trades", "Opens Discover › Careers: pay and training time.", [_text("Which one and why")], _careers("Trades in Discover")),
                              _elsewhere("day_in_life", "Watch a day in the life", "Go to Discover › Apprenticeship options and save one video.", "resources", 1, _talk())]),
            ("Get closer", [_step("program", "Find a program near you", "An apprenticeship, trade school or pre-apprenticeship.", [_text("The program and how to apply")], _resources("Programs in Discover", "apprenticeship")),
                            _step("talk", "Talk to someone in the trade", "A call, a shop visit or a job shadow.", [_text("What you learned"), _photo("Photo")], outcome="experience")]),
        ]),
        _plan("k", "Pick my major or program", "Narrow it down, check the courses, and test it with a real person.", "book", [
            ("Narrow it", [p(), _step("fields", "Save three fields", "Opens Discover › Careers by field of study.", [_text("Your top pick")], _careers("Careers by field of study"))]),
            ("Test it", [_step("requirements", "Read the requirements", "The courses your top pick needs.", [_text("Courses for next term"), _file("The degree map", False)]),
                         _step("talk", "Talk to an advisor or a student in it", "Ask what surprised them.", [_text("What they said")])]),
        ]),
        _plan("l", "Land an internship", "Show your work, update your resume, and apply.", "briefcase", [
            ("Get ready", [p(), _step("project", "Add a project", "A class project counts.", [_text("About the project"), _file("Photos or files", accepts=["document", "image", "video"])], outcome="project"),
                           _step("resume", "Update your resume", "Build it from your portfolio, or upload one.", [_file("Your resume", accepts=["document"])], [_look("Your resume", "/portfolio/resume")])]),
            ("Apply", [_step("openings", "Save five openings", "Opens Discover › Work and jobs, or your school's job board.", [_text("The five")], _resources("Work and jobs in Discover", "internships")),
                       _step("apply", "Apply to three", "Send them.", [_text("Where"), _date("The first deadline")])]),
        ]),
        _plan("m", "Change careers", "Find careers that fit, test one with a real person, and name what carries over.", "rocket", [
            ("Know your options", [p(), _step("compare", "Compare three careers", "Opens Discover › Careers: pay and training.", [_text("The one to test")], _careers("Careers in Discover"))]),
            ("Test the move", [_step("talk", "Talk to someone doing it", "A coffee, a call, a message.", [_text("What they said")]),
                               _step("carries_over", "Name what carries over", "Add your current job and the skills you'd take with you.", [_text("Your job and the skills you'd take")], outcome="experience")]),
        ]),
        _plan("n", "Grow where I work", "Write down your wins, know your worth, and ask.", "star", [
            ("Take stock", [p(), _step("wins", "Write down your wins", "Three things you did that made a difference.", [_text("Your three wins")], outcome="experience"),
                            _step("pay", "Look up what your role pays", "Opens Discover › Careers: pay where you live.", [_text("The range")], _careers("Pay in Discover"))]),
            ("Ask", [_step("skill", "Pick one skill to grow", "Opens Discover on courses and guides. Save one.", [_text("The skill")], _resources("Courses and guides in Discover", "courses")),
                     _step("conversation", "Ask for the conversation", "Book time with your manager.", [_check("I asked"), _date("When it is")])]),
        ]),
        _plan("o", "Get my money in order", "See where your money goes, set one goal, and learn one skill.", "wallet", [
            ("See it", [p(), _elsewhere("budget", "Make a budget for this phase", "Go to this phase's budget on your roadmap and set it up.", "budget", 1, "Ask Coach how to start if budgets are new to you."),
                        # The page asks for a written answer or a photo, one of them; parts can't say "either", so the answer is the required one.
                        _step("track", "Track a week of spending", "Notes app, receipts, your bank app.", [_text("What you spent it on"), _photo("Or a photo of your notes or receipts")])]),
            ("Set it up", [_step("savings", "Set one savings goal", "An amount and a date.", [_text("Your goal"), _date("Your date")]),
                           _elsewhere("money_skill", "Learn one money skill", "Go to Discover › Money and budgeting and save one.", "resources", 1, _talk())]),
        ]),
        _plan("p", "Make the most of a gap year", "Shape the year, find one thing to do, and start it.", "rocket", [
            ("Shape the year", [p(), _elsewhere("gap_phase", "Add your gap year as a phase", "Go to your roadmap and add your gap year as a phase.", "next_phase", 1, _talk()),
                                _step("find", "Find one thing to do", "Opens Discover › Gap year and volunteering.", [_text("What and when")], _resources("Gap year and volunteering in Discover", "gap year"))]),
            ("Do it", [_step("start", "Start it", "Show up for day one.", [_text("How day one went"), _photo()], outcome="experience"),
                       _step("check_in", "Check in at one month", "What's working, what to change.", [_text("What's working, what to change"), _date("Your check-in")])]),
        ]),
    ]


# Seeding -------------------------------------------------------------------------------

def template_uuid(letter: str) -> str:
    return f"{UUID_PREFIX}{letter}"


def sync_starter_plans(db: Session) -> list[GoalTemplate]:
    """Create each starter plan that's missing, as an unpublished draft in the owner organization. Existing ones are
    left as the platform admins have them (PN-77)."""
    from src.services.goals import templates
    from src.services.orgs.owner import require_owner_org

    org = require_owner_org(db)
    made: list[GoalTemplate] = []
    for plan in plans():
        uuid = template_uuid(plan["letter"])
        existing = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == uuid)).first()
        if existing:
            _add_welcome(db, existing)
            _drop_whats_next(db, existing)
            _republish_published(db, existing)
            continue
        now = templates._now()
        template = GoalTemplate(template_uuid=uuid, org_id=int(org.id), title="", document={}, icon=plan["icon"], color=templates._next_color(db, int(org.id)),  # type: ignore[arg-type]
                                draft={"semver": "1.0.0", "note": "Starter plan", "base_version_uuid": None, "started_at": now, "started_by_user_id": None,
                                       WELCOME_ADDED: True, WHATS_NEXT_DROPPED: True},
                                creation_date=now, update_date=now)
        db.add(template)
        db.flush()
        templates._store(db, template, templates._validated(db, template, plan["document"]))
        made.append(template)
    db.commit()
    return made


def _add_welcome(db: Session, template: GoalTemplate) -> None:
    """Welcome goes first in a starter plan's draft made before it existed, once: an admin who takes it out keeps it out."""
    from src.services.goals import templates

    draft = dict(template.draft or {})
    # Only a plan never published: once published, it changes only when an admin edits it.
    if not draft or draft.get(WELCOME_ADDED) or template.published_version_id:
        return
    if not _has_welcome(template.document or {}):
        templates._store(db, template, templates._validated(db, template, _with_welcome(template.document or {})))
    template.draft = {**draft, WELCOME_ADDED: True}
    db.add(template)


def _drop_whats_next(db: Session, template: GoalTemplate) -> None:
    """What's next comes out of a starter plan's draft seeded with it, once: an admin who adds a step back keeps it.
    A plan already published changes only when an admin edits it."""
    from src.services.goals import templates

    draft = dict(template.draft or {})
    if not draft or draft.get(WHATS_NEXT_DROPPED) or template.published_version_id:
        return
    if _has_whats_next(template.document or {}):
        _remove_placeholder_activity(db, template)
        templates._store(db, template, templates._validated(db, template, _without_whats_next(template.document or {})))
    template.draft = {**draft, WHATS_NEXT_DROPPED: True}
    db.add(template)


def _republish_published(db: Session, template: GoalTemplate) -> None:
    """A starter plan published before Welcome went first or What's next came out gets one new version with both
    fixes, each once (its note marks it). Skipped while it is assigned, or while an admin's open draft holds edits of
    their own: a draft opened and left as the live version (UT-77, plans c, g and i) is not an edit. Learners who
    already have the plan keep their version (PN-77), so a goal made from it doesn't stop this."""
    from src.db.goals import GoalAssignment, GoalTemplateVersion
    from src.services.goals import drafts, templates

    live = templates.published_version(db, template)
    if not live:
        return
    fixes = [note for note, needed in ((WELCOME_NOTE, not _has_welcome(live.document or {})), (WHATS_NEXT_NOTE, _has_whats_next(live.document or {})))
             if needed and not db.exec(select(GoalTemplateVersion.id).where(GoalTemplateVersion.template_id == template.id,
                                                                             col(GoalTemplateVersion.note).contains(note))).first()]
    if not fixes:
        return
    if db.exec(select(GoalAssignment.id).where(GoalAssignment.template_id == template.id)).first():
        logger.info("Starter plan %s left as published: it is assigned", template.template_uuid)
        return
    if _draft_has_edits(db, template, live.document or {}):
        logger.info("Starter plan %s left as published: an admin's draft has edits", template.template_uuid)
        return
    document = template.document or {}
    if WELCOME_NOTE in fixes:
        document = _with_welcome(document)
    if WHATS_NEXT_NOTE in fixes:
        _remove_placeholder_activity(db, template)
        document = _without_whats_next(document)
    templates._store(db, template, templates._validated(db, template, document))
    templates.publish_draft(db, template, None, ", ".join(fixes), semver=drafts.suggest(db, template))


def _shape(document: dict) -> dict:
    """The document with activity steps' copy uuids left out: a draft points at working copies, a version at frozen ones."""
    shaped = deepcopy(document)
    for stage in shaped.get("stages") or []:
        for step in stage.get("steps") or []:
            if step.get("type") == "activity":
                step["config"] = {key: value for key, value in (step.get("config") or {}).items() if key != "activity_uuid"}
    return shaped


def _draft_has_edits(db: Session, template: GoalTemplate, live_document: dict) -> bool:
    """Whether the working draft differs from the live version: its steps, or the content of an activity an admin can
    write (built-in activities are rebuilt from code, so theirs doesn't count)."""
    from src.db.learning import LearningActivity
    from src.services.learning.activity_copy import activity_hash

    if _shape(template.document or {}) != _shape(live_document):
        return True
    frozen = {step.get("key"): (step.get("config") or {}).get("activity_uuid")
              for stage in live_document.get("stages") or [] for step in stage.get("steps") or [] if step.get("type") == "activity"}
    for stage in (template.document or {}).get("stages") or []:
        for step in stage.get("steps") or []:
            config = step.get("config") or {}
            if step.get("type") != "activity" or config.get("builtin") or step.get("key") == WHATS_NEXT_KEY:
                continue
            uuids = (config.get("activity_uuid"), frozen.get(step.get("key")))
            working, locked = (db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == uuid)).first() if uuid else None for uuid in uuids)
            if not working or not locked or activity_hash(db, working) != activity_hash(db, locked):
                return True
    return False


def _remove_placeholder_activity(db: Session, template: GoalTemplate) -> None:
    """The empty activity the placeholder step made, so it doesn't linger in the template's activity list."""
    from src.db.learning import LearningActivity, LearningPage

    for stage in (template.document or {}).get("stages") or []:
        for step in stage.get("steps") or []:
            uuid = (step.get("config") or {}).get("activity_uuid")
            if step.get("key") != WHATS_NEXT_KEY or not uuid:
                continue
            activity = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == uuid)).first()
            if (activity and activity.goal_template_id == template.id and activity.frozen_from_id is None
                    and not db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id)).first()):
                db.delete(activity)


def sync_starter_plans_on_startup(engine) -> None:
    try:
        with Session(engine) as db:
            made = sync_starter_plans(db)
            if made:
                logger.info("Seeded %d starter plans", len(made))
            # Built-in steps made when they were one page asking everything get their real pages (C-7, C-8).
            from src.services.learning import builtin_activities

            upgraded = builtin_activities.upgrade_older(db)
            db.commit()
            if upgraded:
                logger.info("Rebuilt %d built-in activities as pages", upgraded)
    except Exception as error:  # noqa: BLE001 - never block startup on this
        logger.warning("Starter plans seed skipped (non-fatal): %s", error)
