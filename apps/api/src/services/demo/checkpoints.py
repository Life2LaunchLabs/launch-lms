"""Export the designated learner and connected content using explicit policies.

Unknown tables are empty, rather than implicitly exporting new private features.
Foreign-key closure follows parents; children require an approved content policy.
"""

from base64 import b64encode
from datetime import date, datetime
from enum import Enum

from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlmodel import Session, SQLModel

CONTENT = frozenset(
    """
organization organizationconfig role learningactivity learningpage learningvariable
goal_template goal_template_version goal_template_authorization goal_template_learner_access
organizationplanrole requirementframework requirementframeworkversion requirementnode
resourcetag resourcetaglink resource resourcesearchdocument
resourcechannel resourcechannelresource resourceauthor
usergroup usergroupresource newsarticle
goal_template_listing orgsavedchannel orgsavedresource plan_collection plan_collection_item
usergroupstaff
""".split()
)
PERSONAL = frozenset(
    """
userorganization usergroupuser learningrun
learningresponseattempt badge_award plan_join_request
requirementenrollment usersavedresource userresourcechannel resourcenoteblock
portfolio hubconversation hubmemorypreference hubmemory hubmemorydeletion hubeditrun
inboxmessage mediaasset mediafolder
lifeplan phasethreshold planweeklyfocus eppcourse epprecord learnersupport hubquestion hubgoaldraft careerskip
phaseresourcelist
""".split()
)
# These rows belong to the fake learner but carry the catalog creator's org_id.
# Keep their prepared state when the fictional org uses a shared live plan.
CATALOG_PERSONAL = frozenset("learningrun badge_award".split())
CHILDREN = frozenset(
    """
learningpageprogress usersavedresourcechannel portfoliosection
projectitem projectitemblock timelineentry timelineentryblock timelineprojectlink
portfoliolink profiletrait planrole goal_stage goal_step step_progress step_entry goal_story
planattachment planactivity hubconversationmessage hubconversationmessageresource
hubconversationresource hubconversationcontext hubmemorysource hubconversationmessagememory hubeditrunevent
hubeditobjectstate requirementattainmentsource
portfolioresult portfolioperson portfolioquote portfoliocontact portfoliocredential
portfoliodocument portfolioimport resumeversion
""".split()
)
# Connect chats: only those whose every member is in the cohort (scenario.py drops
# the rest), and only messages the cohort wrote.
CONNECT = frozenset(
    """
conversation conversationmember conversationmessage conversationmessageref conversationreaction conversationtopic conversationtopicmember
""".split()
)
# Platform reference data with nothing personal in it (sourced budget estimates, the
# career and school catalogs). Too large to copy into every visitor workspace, so a
# workspace reads the live rows through a read-only view (namespaces.materialize).
REFERENCE = frozenset("estimatesource estimatefact careerentry schoolentry programentry".split())
CORE = frozenset(
    "user goal plancollaborator goal_assignment requirementassignmentbatch".split()
)
# Captured only for the cohort's own goals, and only invitations to cohort emails.
SCENARIO = frozenset("planinvitation plancollaboratorrequest".split())
# Private peer work is deliberately excluded even when it belongs to an included org.
ANCHORS = {
    "goal_template_version": "template_id",
    "goal_template_authorization": "template_id",
    "goal_template_learner_access": "template_id",
    "learningactivity": "goal_template_id",
    "learningpage": "activity_id",
    "learningvariable": "org_id",
    "learningpageprogress": "run_id",
    "usersavedresourcechannel": "saved_resource_id",
    "portfoliosection": "portfolio_id",
    "projectitem": "portfolio_id",
    "projectitemblock": "project_item_id",
    "timelineentry": "portfolio_id",
    "timelineentryblock": "timeline_entry_id",
    "timelineprojectlink": "timeline_entry_id",
    "portfoliolink": "portfolio_id",
    "profiletrait": "portfolio_id",
    "planrole": "goal_id",
    "goal_stage": "goal_id",
    "goal_step": "goal_id",
    "step_progress": "step_id",
    "step_entry": "step_id",
    "goal_story": "goal_id",
    "planattachment": "goal_id",
    "planactivity": "goal_id",
    "planinvitation": "goal_id",
    "plancollaboratorrequest": "goal_id",
    "hubconversationmessage": "conversation_id",
    "hubconversationmessageresource": "message_id",
    "hubconversationresource": "conversation_id",
    "hubconversationcontext": "conversation_id",
    "hubmemorysource": "memory_id",
    "hubconversationmessagememory": "message_id",
    "hubeditrunevent": "run_id",
    "hubeditobjectstate": "run_id",
    "requirementattainmentsource": "enrollment_id",
    "requirementframeworkversion": "framework_id",
    "requirementnode": "version_id",
    "resourcetaglink": "resource_id",
    "resourcechannelresource": "channel_id",
    "plan_collection_item": "collection_id",
    "portfolioresult": "portfolio_id",
    "portfolioperson": "portfolio_id",
    "portfolioquote": "portfolio_id",
    "portfoliocontact": "portfolio_id",
    "portfoliocredential": "portfolio_id",
    "portfoliodocument": "portfolio_id",
    "portfolioimport": "portfolio_id",
    "resumeversion": "portfolio_id",
    "conversationmember": "conversation_id",
    "conversationmessage": "conversation_id",
    "conversationmessageref": "message_id",
    "conversationreaction": "message_id",
    "conversationtopic": "conversation_id",
    "conversationtopicmember": "topic_id",
}
# Never exported: credentials, payments, moderation, operator tooling, other
# people's requests and demo control state. A new table must be added to one of
# these sets on purpose (test_demo_classification); unknown tables stay empty.
FORBIDDEN = frozenset(
    """
apitoken ssoconnection canvasconnection canvascoursegroup canvasuserlink canvasplanlink canvasscore useremail auditlog recommendationevent
paymentsconfig paymentsenrollment paymentsoffer paymentsofferresource paymentsgroup
paymentsgroupresource paymentsgroupsync organizationinvitation organizationjoinlink heldportfolioimport
resourcecomment resourcecommentreport
inboxmessagetemplate
feedbackjiraconfiguration feedback_list_cache feedback_submission feedback_submission_file
oauthauthorizationcode oauthclient oauthgrant org_signing_key platformsecret contenttranslation
coach_note coach_playbook coach_policy coach_provider_key coach_release coach_report coach_departure
coach_test coach_test_run coach_avatar_set coach_embedding coach_agent conversationreport userblock
insight_dashboard insight_capture insight_capture_rule learningactivitypreview learningcontentbackup
organization_join_request organization_removal plan_request notification_event
democheckpoint democonfiguration demomember demosession demousage
test_cohort test_persona test_cohort_org test_mail test_invitee test_login_ticket test_event test_checkpoint
""".split()
)
CLASSIFIED = (
    CONTENT, PERSONAL, CHILDREN, CONNECT, REFERENCE, CORE, SCENARIO, FORBIDDEN,
)


def unclassified(tables) -> set[str]:
    """Tables no policy names: they would silently publish empty."""
    return set(tables) - frozenset().union(*CLASSIFIED)


def encode_value(value):
    if isinstance(value, bytes):
        return {"$bytes": b64encode(value).decode()}
    if isinstance(value, (datetime, date)):
        return {"$date": value.isoformat()}
    if isinstance(value, Enum):
        return value.name
    if isinstance(value, dict):
        return {key: encode_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [encode_value(item) for item in value]
    if hasattr(value, "tolist"):
        return value.tolist()
    return value


def capture(db: Session, main_org_id: int, user_ids: set[int]) -> dict:
    """Capture demo users, every org they belong to and the main portal org."""
    tables = SQLModel.metadata.tables
    rows: dict[str, dict] = {name: {} for name in tables}

    def add(name, values):
        table = tables[name]
        for value in values:
            record = dict(value)
            key = tuple(record[c.name] for c in table.primary_key)
            rows[name][key] = record

    def read(name, condition):
        return db.execute(select(tables[name]).where(condition)).mappings().all()

    memberships = read(
        "userorganization", tables["userorganization"].c.user_id.in_(user_ids)
    )
    # The main org always exists in a copy: the demo host routes bare paths to it.
    org_ids = {record["org_id"] for record in memberships} | {main_org_id}
    add("user", read("user", tables["user"].c.id.in_(user_ids)))
    add("organization", read("organization", tables["organization"].c.id.in_(org_ids)))
    add("userorganization", memberships)
    for name in PERSONAL:
        table = tables[name]
        owner = next(
            (
                table.c[key]
                for key in ("user_id", "recipient_user_id", "owner_user_id")
                if key in table.c
            ),
            None,
        )
        if owner is not None:
            condition = owner.in_(user_ids)
            if "org_id" in table.c and name not in CATALOG_PERSONAL:
                condition &= table.c.org_id.in_(org_ids)
            add(name, read(name, condition))
    goal = tables["goal"]
    collaborators = read(
        "plancollaborator", tables["plancollaborator"].c.user_id.in_(user_ids)
    )
    goal_ids = {record["goal_id"] for record in collaborators}
    add(
        "goal",
        read(
            "goal",
            or_(
                goal.c.subject_user_id.in_(user_ids),
                goal.c.owner_user_id.in_(user_ids),
                goal.c.id.in_(goal_ids),
            ),
        ),
    )
    rows["goal"] = {
        key: record
        for key, record in rows["goal"].items()
        if record["org_id"] is None or record["org_id"] in org_ids
    }
    # Include collaborators only on this learner's goals, never their other work.
    add(
        "plancollaborator",
        read(
            "plancollaborator",
            tables["plancollaborator"].c.goal_id.in_(
                [record["id"] for record in rows["goal"].values()]
            ),
        ),
    )
    for name in CONTENT:
        table = tables[name]
        if "org_id" in table.c:
            condition = table.c.org_id.in_(org_ids)
            add(name, read(name, condition))
        elif name == "role":
            add(name, read(name, table.c.org_id.is_(None)))
        elif name == "goal_template_authorization":
            add(
                name,
                read(
                    name,
                    or_(
                        table.c.issuer_org_id.in_(org_ids),
                        table.c.creator_org_id.in_(org_ids),
                    ),
                ),
            )
        elif name == "resourceauthor":
            add(name, read(name, table.c.user_id.in_(user_ids)))
    # Discover lists every plan offered to learners on the platform, not only
    # those of the demo users' orgs. Parents and paths follow by FK closure.
    catalog(add, read, tables)
    # Group/resource links use UUIDs rather than a database foreign key.
    # Preserve shared catalog resources assigned to the fictional cohort.
    resource_uuids = {
        record["resource_uuid"] for record in rows["usergroupresource"].values()
    }
    resource_uuids |= {
        record["resource_uuid"] for record in rows["resourceauthor"].values()
    }
    if resource_uuids:
        add(
            "resource",
            read("resource", tables["resource"].c.resource_uuid.in_(resource_uuids)),
        )
    for name in ("goal_assignment", "requirementassignmentbatch"):
        add(name, read(name, tables[name].c.org_id.in_(org_ids)))
    # Chats a cohort member is in; members, messages and reactions follow by anchor.
    member = tables["conversationmember"]
    add(
        "conversation",
        read(
            "conversation",
            tables["conversation"].c.id.in_(
                select(member.c.conversation_id).where(member.c.user_id.in_(user_ids))
            ),
        ),
    )
    # Iterate to a fixed point; never follow private peer state or credential tables.
    allowed = SCENARIO | CONTENT | PERSONAL | CHILDREN | CONNECT | CORE
    for _ in range(len(tables)):
        before = sum(map(len, rows.values()))
        for name in allowed:
            table = tables[name]
            for column in table.c:
                for fk in column.foreign_keys:
                    parent = fk.column.table.name
                    if parent not in allowed:
                        continue
                    values = {
                        record[column.name]
                        for record in rows[name].values()
                        if record[column.name] is not None
                    }
                    if values:
                        if parent == "user":
                            values &= user_ids
                        add(parent, read(parent, fk.column.in_(values)))
                    if ANCHORS.get(name) == column.name:
                        parent_values = {
                            record[fk.column.name] for record in rows[parent].values()
                        }
                        if parent_values:
                            condition = column.in_(parent_values)
                            if name == "goal_template_authorization":
                                # Approved plan permissions are who runs a plan (and awards its badge); pending asks stay out.
                                condition &= table.c.status == "approved"
                            add(name, read(name, condition))
        if before == sum(map(len, rows.values())):
            break
    # Catalog issuers show their branding; their other content stays out.
    add(
        "organizationconfig",
        read(
            "organizationconfig",
            tables["organizationconfig"].c.org_id.in_(
                [record["id"] for record in rows["organization"].values()]
            ),
        ),
    )
    # Issuer staff never sign in to a demo copy: every captured plan an issuer runs lets learners start at once.
    for record in rows["goal_template_learner_access"].values():
        record["access"] = "open"
    # Role IDs are global in legacy authorization; include definitions, not memberships.
    add(
        "role",
        read(
            "role",
            or_(
                tables["role"].c.org_id.in_(org_ids), tables["role"].c.org_id.is_(None)
            ),
        ),
    )
    for record in rows["user"].values():
        record.update(
            password="!demo-login-disabled",
            is_superadmin=False,
            failed_login_attempts=0,
            locked_until=None,
            last_login_ip=None,
        )
    from src.services.demo.scenario import exclude_real_users

    exclude_real_users(rows, tables, user_ids, PERSONAL)
    # Empty live-only tokens embedded in configuration/content JSON; never copy scripts.
    for name, records in rows.items():
        for record in records.values():
            for column in tables[name].c:
                if record[column.name] is not None and any(
                    fk.column.table.name not in allowed for fk in column.foreign_keys
                ):
                    if not column.nullable:
                        raise HTTPException(
                            422,
                            f"This account references unsupported demo data in {name}. Contact the platform team before publishing.",
                        )
                    record[column.name] = None
            if name == "organization":
                record["scripts"] = {}
            for key, value in record.items():
                if any(
                    part in key.lower()
                    for part in ("secret", "password", "token", "api_key", "ciphertext")
                ):
                    if key != "password":
                        record[key] = None if tables[name].c[key].nullable else ""
                elif isinstance(value, (dict, list)):
                    record[key] = scrub_json(value)
    # Imported cross-org badge dependencies bring their org/config, preserving issuer relationships.
    return {
        name: [encode_value(value) for value in records.values()]
        for name, records in rows.items()
        if records
    }


def catalog(add, read, tables) -> None:
    """Mirror the learner Discover catalog (goals.plan_joining.offers): plans offered open or by request,
    with the organizations approved to run them."""
    access = tables["goal_template_learner_access"]
    offered = read("goal_template_learner_access", access.c.access.in_(["open", "request"]))
    add("goal_template_learner_access", offered)
    template_ids = list({record["template_id"] for record in offered})
    if template_ids:
        authorization = tables["goal_template_authorization"]
        add(
            "goal_template_authorization",
            read(
                "goal_template_authorization",
                authorization.c.template_id.in_(template_ids)
                & (authorization.c.status == "approved"),
            ),
        )


def scrub_json(value):
    if isinstance(value, dict):
        return {
            key: (
                None
                if any(
                    part in key.lower()
                    for part in ("secret", "password", "token", "api_key", "ciphertext")
                )
                else scrub_json(item)
            )
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [scrub_json(item) for item in value]
    return value
