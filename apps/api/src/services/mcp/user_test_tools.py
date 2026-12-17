"""User test tools on the MCP server: platform admins run a test cohort and test as its personas."""

from __future__ import annotations

from src.services.mcp.tool import Tool
from src.services.user_tests import mcp as tests_mcp

_COHORT = {"cohort_uuid": {"type": "string", "description": "From list_test_cohorts or create_test_cohort."}}
_PERSONA = {"user_id": {"type": "integer", "description": "The persona's user_id, from get_test_cohort."}}
_INVITEE = {"invitee_id": {"type": "integer", "description": "Instead of user_id, for someone the run will invite who hasn't signed up yet (get_test_cohort's invitees)."}}
_STAGE = {
    "type": "object",
    "properties": {
        "title": {"type": "string", "maxLength": 120},
        "goal": {"type": "string", "maxLength": 2000, "description": "What the persona wants, in their own words. Never name a feature, screen or button: not \"Make your first badge\" but \"Give students something to show for finishing the course\"."},
        "after": {"type": "object", "description": "Wait for another persona to finish one of its stages first.",
                  "properties": {"persona": {"type": "string", "description": "That persona's handle."}, "stage": {"type": "string", "description": "That stage's key: its title in lowercase with dashes."}},
                  "required": ["persona", "stage"]},
        "personas": {"type": "array", "items": {"type": "string"}, "description": "Handles of the personas this stage is for (a counselor's stage, a student's stage). Leave out for everyone."},
    },
    "required": ["title"],
}
_FINDING = {
    "kind": {"type": "string", "enum": ["bug", "confusion", "wish"], "description": "bug: something broke; confusion: the persona couldn't tell what to do; wish: something they wanted that isn't there."},
    "severity": {"type": "string", "enum": ["low", "medium", "high"], "description": "high: the persona couldn't go on."},
    "stage_key": {"type": "string"},
    "page": {"type": "string", "description": "The page's path, e.g. /orgs/acme/plans."},
    "what_happened": {"type": "string", "maxLength": 4000},
    "what_wanted": {"type": "string", "maxLength": 4000},
}


def _tool(name: str, title: str, description: str, properties: dict, required: list[str], handler, write: bool = False) -> Tool:
    return Tool(
        name, title, f"Platform admins only. {description}", {"properties": properties, "required": required} if required else {"properties": properties},
        handler, scope="user_tests:write" if write else "user_tests:read", read_only=not write, org_scoped=False, platform=True,
    )


USER_TEST_TOOLS = [
    _tool("list_test_cohorts", "List user test cohorts", "Test runs with their status and persona counts, and how a run works.", {}, [], tests_mcp.list_test_cohorts),
    _tool("list_demo_cast", "List the demo cast", "The one cast of made-up learners used by demo sessions, the Coach sandbox, Coach tests and personas: each person's handle, name, who they are, their goal count and what Coach knows about them. One is a brand-new learner with no profile yet (handle new-learner), for testing onboarding. Pass a handle as cast to add_test_personas to start a persona as that person.", {}, [], tests_mcp.list_demo_cast),
    _tool("get_test_cohort", "Read a test cohort", "A run's personas (user_id, handle, brief, email), its stages and the run board.", _COHORT, ["cohort_uuid"], tests_mcp.get_test_cohort),
    _tool("create_test_cohort", "Create a test cohort", "Start a test run. It closes on its own after `days`.", {
        "name": {"type": "string", "maxLength": 120}, "days": {"type": "integer", "minimum": 1, "maximum": 30}, "notes": {"type": "string", "maxLength": 2000},
    }, ["name"], tests_mcp.create_test_cohort, write=True),
    _tool("add_test_personas", "Add test personas", "Make fresh persona accounts in a run. Each joins the main organization; org_owner also makes an organization it owns.", {
        **_COHORT,
        "personas": {"type": "array", "minItems": 1, "maxItems": 50, "items": {"type": "object", "properties": {
            "cast": {"type": "string", "maxLength": 40, "description": "A handle from list_demo_cast: the persona starts as that person, with their name, profile, goals and history copied in (has_account or platform_admin only). Its login is still the persona's own."},
            "first_name": {"type": "string", "maxLength": 60, "description": "Needed unless cast is given."}, "last_name": {"type": "string", "maxLength": 60},
            "brief": {"type": "string", "maxLength": 4000, "description": "Who they are and how they use technology. Only the console and the tester see it."},
            "start_state": {"type": "string", "enum": ["has_account", "new_signup", "org_creator", "org_owner", "invitee", "platform_admin"], "description": "has_account: an existing learner. new_signup: just signed up from the front page, so their first link lands where a real sign-up does (their first phase). org_creator: just signed up to set up an organization, so their first link opens org set-up (/start). org_owner: already runs an org. invitee: not signed up yet, only a reserved address (returned as email, with an invitee_id) for a persona to invite; read its mail with read_test_mail and open a signed-out browser for it with open_as_test_persona (invitee_id), where signing up makes it a persona of the run. platform_admin: a learner who is also a platform admin on this test site only, to test Platform pages such as Platform › Coach and the Coach sandbox (never anywhere user tests are off)."}, "org_name": {"type": "string", "maxLength": 100},
        }}},
    }, ["cohort_uuid", "personas"], tests_mcp.add_test_personas, write=True),
    _tool("replay_test_cohort", "Run a test story again", "Start a new cohort with fresh personas like this one's (names, briefs, starting state, test orgs) and the same stages, for example to retest after a fix. Nothing the first run did is copied.", {
        **_COHORT, "days": {"type": "integer", "minimum": 1, "maximum": 30},
    }, ["cohort_uuid"], tests_mcp.replay_test_cohort, write=True),
    _tool("set_test_stages", "Set a test run's stages", "Replace the run's stages (at most 20). A stage with `personas` is only theirs (each role gets its own stages); one without is for everyone.", {
        **_COHORT, "stages": {"type": "array", "maxItems": 20, "items": _STAGE},
    }, ["cohort_uuid", "stages"], tests_mcp.set_test_stages, write=True),
    _tool("get_test_board", "Read the run board", "Every persona against every stage: not started, waiting on someone, in progress, done or stuck. Stuck personas come first.", _COHORT, ["cohort_uuid"], tests_mcp.get_test_board),
    _tool("open_as_test_persona", "Open the site as a test persona", "A one-use link that signs a browser in as the persona and opens target_path. Use a fresh browser session for each persona. Also returns the persona's email and password, which sign it back in on the Login form after it signs out, still sealed in the run. With invitee_id it opens a signed-out browser that may sign up with the invitee's address.", {
        **_PERSONA, **_INVITEE, "target_path": {"type": "string", "maxLength": 1000, "description": "A path such as /start, or a link's full url from read_test_mail, which signs in on that link's own site."},
        "valid_minutes": {"type": "integer", "minimum": 1, "maximum": 30, "description": "How long the link waits to be opened (default 1). Raise it to hand the link to a browser elsewhere, or to sign a persona back in after its session drops."},
    }, [], tests_mcp.open_as_test_persona, write=True),
    _tool("read_test_mail", "Read a test persona's email", "The persona's inbox (email the site sent it, held back from delivery), or one email as text with its links (pass mail_id). With invitee_id, mail sent to that reserved address.", {
        **_PERSONA, **_INVITEE, "mail_id": {"type": "integer"}, "limit": {"type": "integer", "minimum": 1, "maximum": 100},
    }, [], tests_mcp.read_test_mail),
    _tool("report_test_progress", "Report a persona's progress", "Mark where the persona is on a stage.", {
        **_PERSONA, "stage_key": {"type": "string"}, "status": {"type": "string", "enum": ["not_started", "in_progress", "done", "stuck"]}, "note": {"type": "string", "maxLength": 2000},
    }, ["user_id", "stage_key", "status"], tests_mcp.report_test_progress, write=True),
    _tool("log_test_finding", "Log a test finding", "Note a bug, a confusing moment or a wish, as the persona met it.", {**_PERSONA, **_FINDING}, ["user_id", "kind", "what_happened"], tests_mcp.log_test_finding, write=True),
    _tool("log_test_step", "Log a step the persona took", "Record one interaction for the story map, as it happens: what the persona did or tried, whether it worked, and what they wanted. Log steps that worked too, not only problems.", {
        **_PERSONA, "did": {"type": "string", "maxLength": 1000, "description": "What they did or tried, in their words."},
        "outcome": {"type": "string", "enum": ["worked", "struggled", "couldnt"]}, "wanted": {"type": "string", "maxLength": 1000, "description": "What they wanted to do or see, possible or not."},
        "stage_key": {"type": "string"}, "page": {"type": "string", "description": "The page's path."},
    }, ["user_id", "did"], tests_mcp.log_test_step, write=True),
    _tool("capture_test_checkpoint", "Capture a test run checkpoint", "Capture the run's world now (its personas, their orgs and the main org) as a checkpoint that can become the demo. A stage is also captured on its own when its last persona reports it done.", {
        **_COHORT, "stage_key": {"type": "string", "description": "The stage this checkpoint follows. Omit for a checkpoint between stages."}, "label": {"type": "string", "maxLength": 120},
    }, ["cohort_uuid"], tests_mcp.capture_test_checkpoint, write=True),
    _tool("publish_test_checkpoint", "Publish a checkpoint as the demo", "Make a checkpoint (from get_test_cohort) the live demo: new visitors get a private copy of it and can pick any of the run's personas. Publish only when the admin asks.", {
        "checkpoint_id": {"type": "string"},
    }, ["checkpoint_id"], tests_mcp.publish_test_checkpoint, write=True),
    _tool("get_test_report", "Read a test run's report", "The run's findings and refused actions as Markdown, grouped by kind, then every logged step as a story-map table, and the release the site runs.", _COHORT, ["cohort_uuid"], tests_mcp.get_test_report),
    _tool("close_test_cohort", "Close a test cohort", "End a run now: its personas are signed out and can't sign in again.", _COHORT, ["cohort_uuid"], tests_mcp.close_test_cohort, write=True),
    _tool("purge_test_cohort", "Purge a closed test cohort", "Delete a closed run's personas and orgs, keeping its mail and report. A dry run (the default) only counts; pass dry_run false only when the admin asks.", {
        **_COHORT, "dry_run": {"type": "boolean"},
    }, ["cohort_uuid"], tests_mcp.purge_test_cohort, write=True),
]
