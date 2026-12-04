# Plan template authoring guide (goal templates, format version 1)

A plan template is a reusable goal: staff assign it to a learner or a group,
learners can join it from Discover, and each one issued becomes the learner's
own goal. A template can earn a badge (see "The badge it earns").
The whole template is one Goal Template Document: stages, and in each stage an
ordered list of typed steps.

```json
{
  "format": "launch-lms.goal-template",
  "format_version": 1,
  "template": {"title": "Career Ready", "description": "...", "instructions": "..."},
  "roles": {"definitions": [...], "subject_role_key": "subject", "staff_role_key": "reviewer"},
  "stages": [
    {
      "key": "stage_…",
      "title": "Explore",
      "description": "",
      "timing": "First month",
      "duration_weeks": 4,
      "steps": [
        {
          "key": "step_…",
          "type": "upload",
          "title": "Draft a resume",
          "description": "",
          "config": {"slots": [{"key": "resume", "label": "Your resume", "kinds": ["document"]}]},
          "materials": [],
          "completed_by": "learner",
          "review_required": true,
          "reviewer_guidance": "Check it fits on one page.",
          "staff_guide": "",
          "staff_materials": [],
          "after": [],
          "due_week": 2,
          "requirement_node_uuids": []
        }
      ]
    }
  ]
}
```

## Stages and steps

- Stages run in document order; steps run in order within their stage. Move a
  step by moving it to another stage's list.
- Keep `key` on every stage and step that already exists; omit it for new ones
  and the server assigns one. Keys are how versions, issued goals, requirement
  links and `after` refer to steps.
- Leaving a stage or step out removes it from the draft. Goals already issued
  keep their copy. Validation lists removals as warnings; confirm them with the
  admin before saving.
- `timing` is a rough label shown when there are no dates ("First month").
  `duration_weeks` lets steps set a `due_week` within the stage.

## Step types

Every step has exactly one `type`, and `config` holds that type's settings.

| type | config | the learner | done when |
|---|---|---|---|
| `task` | optional `list`: `{label, target, item_kind: "text"\|"link"}`; `photo: true` asks for a photo to show it's done ("build it and show me"); `ask: true` asks a question they answer on the step (a title or description with a question offers the answer box anyway) | ticks it, adds list items, adds a photo from their camera or photos, or answers the question | ticked, the list reaches `target`, a photo is added when `photo` is set, and an answer is given when `ask` is set |
| `upload` | `slots`: `[{key, label, kinds: ["image","video","document","link"]}]` | adds one file per slot | every slot is filled |
| `write` | `prompt`, optional `max_words` | writes a text answer | handed in |
| `activity` | `activity_uuid` (set by the server), `builtin` (optional, new steps only) | plays an interactive activity | the run finishes (and is graded, if it needs grading) |
| `event` | `date`, `start_time`, `end_time`, `place`, `url`, `rsvp` | RSVPs, adds it to their calendar | attended |
| `badge` | `template_uuid` (another plan that earns a badge) | earns that plan's badge | the badge is awarded |
| `portfolio` | `part`: `projects`, `timeline`, `results`, `traits`, `credentials`, `recommendations`, `badges`, `welcome` or `launch`; `count` (default 1); optional `filter` narrows it: a result's kind (`strengths`, `interests`, `personality`, `values`, `skills`, `other`), a timeline entry's type, a credential's kind (`card`, `certificate`, `diploma`, `test_score`) or a trait's type (`strength`, `value`). Older steps use `check` instead | adds to their portfolio, sees which items count, and can hide items from the step while enough stay showing | their portfolio has at least `count` of the part (already enough when they get there counts) |
| `decision` | `question`, `options`: `[{key, label}]`, `multiple`, `allow_other` | chooses | a choice is saved |
| `routine` | `cadence` (`daily`, `weekly` or `monthly`), `days` (weekly: 0 Sunday to 6 Saturday; monthly: 1 to 31), `action`: `{kind: list|number|check, target, label, unit, series}` | logs the action each time it comes round; a chart of past times | the learner ends it, or its close date or its stage's end comes first |
| `explore` | `question`, optional `suggestions`: `[{resource_uuid, title}]` (library resources to start from), `ratings` (rate each find 1 to 5) | collects resources, links, files and notes on a board, pins the ones that matter, then writes their outcome | the outcome is saved |
| `resources` | `resources`: `[{resource_uuid, title}]` (1 to 8 library resources to check out), optional `required` (how many must be opened; 0 or left out means all) | opens each resource from the step and can leave a note on it; staff see what was opened, when, and the notes | a learner step finishes on its own once enough are opened; with `completed_by: "staff"` staff mark it done |

Every step also has the learner's own note, added while it's open or after it's done; don't
add a config field asking for a reflection or a reason.

Unknown config keys are errors. Activity, badge and portfolio steps finish on
their own, so they are always `completed_by: "learner"`.

## Who completes a step

- `completed_by: "learner"` (default): the learner finishes it.
- `completed_by: "staff"`: staff mark it done (an interview, a meeting).
- `review_required: true` (learner steps only): the learner submits, and staff
  approve it before it counts. Staff steps are never reviewed.
- `reviewer_guidance` tells staff what to look for, one point per line.
  Learners never see it.

## Materials

`materials` are things to read or watch on the step:
`{"kind": "link", "title": "...", "url": "https://..."}` or
`{"kind": "resource", "resource_uuid": "...", "title": "..."}`.

## Staff guide

Each step can carry a guide for the staff who run it, like a lesson plan:
`staff_guide` is free text (what to do in the session, timing, what to prepare)
and `staff_materials` are files and links in the same shape as `materials`
(a lesson packet, slides, an answer key). Staff see them when they get ready
for the step; learners never do.

## Activity steps

Add one by giving a new step `"type": "activity"` with no `config` and saving.
The saved document shows `config.activity_uuid`; write its pages with the
activity tools (`get_activity`, `get_activity_schema`, `validate_activity`,
`preview_activity`, `save_activity`). Activity edits change the draft and
reach learners when the template is published.

A built-in activity: give the new step `"config": {"builtin": "interest_quiz"}`
(or `"picture_sort"`). The step gets an activity whose one page asks it, and
taking it in the plan writes the learner's result to their portfolio exactly as
taking it from the portfolio does, then completes the step.

## The badge it earns

Add a `badge` block at the top level of the document to make finishing the plan
earn a badge (an Open Badges 3.0 credential). Leave it out for a plan without one.

```json
"badge": {
  "kind": "Badge",
  "skills": ["Interviewing", "Resume writing"],
  "style": "modern",
  "name": "",
  "image_url": "",
  "human_code": "", "field_of_study": "", "specialization": "",
  "credits_available": null, "in_language": "en"
}
```

`kind` is one of `Badge`, `CertificateOfCompletion`, `Competency`,
`Certification` or `Award`; `style` is the certificate's look (`classic`,
`modern` or `minimal`). Everything else comes from the plan: its title (unless
`name` overrides it) and description, its cover image (unless `image_url`
does; get one from `upload_media`), its steps as the criteria, the requirement nodes its steps link to as
the alignment, the organization as creator and the published version. The
badge is drafted and published with the plan, and each award keeps the version
it was earned on.

## Badge steps

A `badge` step asks the learner to earn another plan's badge:
`{"type": "badge", "config": {"template_uuid": "goal_template_…"}}`. The other
plan needs a `badge` block. The step is done once the learner is awarded that badge.

## When steps open and close

Every step sits inside its stage. A stage runs from its start until the next
stage starts (the last one until the goal's target date); `duration_weeks`
spaces stages out when a goal is assigned with a start date.

- A step opens when its stage starts, or once the steps listed in `after` (by
  key) are finished. A step waiting on review counts as finished for opening
  what follows. A step can't wait on one in a later stage, or on one that
  waits on it.
- A step closes when its stage ends, or `due_week` weeks into the stage.
  Closing never locks a step; it shows as late.

## Requirements

`requirement_node_uuids` links a step to leaf requirement nodes (see
`list_requirement_frameworks`); finishing the step credits them. Link steps in
different templates to the same nodes to say they achieve the same thing.
`set_objective_requirements` changes one step's links (pass `step_key`).

## Roles

Roles decide what each person on an issued goal can do. Keys `subject` (the
learner), `plan_admin` and the staff role must exist. Capabilities:
`view_plan`, `comment`, `contribute_fields`, `update_progress`,
`request_collaborators`, `contribute_restricted_fields`,
`complete_restricted_objectives`, `review_submissions`,
`edit_plan_details`, `edit_structure`, `edit_schedule`, `complete_plan`,
`archive_plan`, `manage_collaborators`, `manage_roles`.
Omit `roles` to use the defaults.

## Versions

Saving edits the draft. `publish_plan_template` (only when the admin asks)
makes it the version new assignments and learners joining from Discover get. Goals already
issued keep their version and their learners' answers.
