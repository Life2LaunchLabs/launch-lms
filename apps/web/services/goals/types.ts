// The goal model as the API returns it. Mirrors apps/api/src/services/goals.
import type { BadgeSummary, TemplateBadge } from '@services/badges/badges'

export type StepTypeKey = 'step' | 'complete' | 'task' | 'upload' | 'write' | 'activity' | 'event' | 'badge' | 'portfolio' | 'decision' | 'routine' | 'explore' | 'resources'
export type StepStatus = 'not_started' | 'in_progress' | 'submitted' | 'changes_requested' | 'completed' | 'excused'
export type NodeState = 'locked' | 'open' | 'started' | 'waiting' | 'retry' | 'done'
export type StepCompleter = 'learner' | 'staff'
export type CompletionMethod = 'learner' | 'staff' | 'auto'
export type GoalStatus = 'draft' | 'pending' | 'active' | 'finished' | 'archived'
export type GoalOwnership = 'personal' | 'external'
export type GoalSource = 'none' | 'assignment' | 'joined' | 'template'
export type EntryKind = 'file' | 'link' | 'item' | 'resource' | 'note' | 'log'

export interface PersonSummary {
  id: number
  user_uuid?: string
  username: string
  name: string
  avatar_image?: string | null
}

export interface TaskConfig { list?: { label?: string; target?: number; item_kind?: 'text' | 'link' }; /** Asks for a photo to show it's done; one is needed to finish. */ photo?: boolean; /** Asks a question answered on the step; an answer is needed to finish. */ ask?: boolean }
export interface UploadSlot { key: string; label: string; kinds: Array<'image' | 'video' | 'document' | 'link'>; optional?: boolean }
export interface UploadConfig { slots: UploadSlot[] }
export interface WriteConfig { prompt?: string; max_words?: number }
/** A built-in activity (C-7) names the assessment its one page asks. */
export interface ActivityConfig { activity_uuid: string; builtin?: 'interest_quiz' | 'picture_sort' | 'pathway_profiler' | 'welcome' | null; /** A coach activity (CO-6): Coach runs a script of beats. */ coach?: boolean | null; /** A coach activity's answers also go into the portfolio as this when it's finished (CH-16). */ outcome?: { kind: 'project' | 'experience' } | null }
export interface EventConfig { date?: string; start_time?: string; end_time?: string; place?: string; url?: string; rsvp?: boolean }
/** A badge step: done when the learner holds the badge of this plan. */
export interface BadgeConfig { template_uuid: string }
export type PortfolioPart = 'projects' | 'timeline' | 'results' | 'traits' | 'credentials' | 'recommendations' | 'badges' | 'welcome' | 'launch'
/** A portfolio step: "have at least `count` of `part`", narrowed by `filter`. Older steps carry a one-off `check` instead. */
export interface PortfolioConfig { check?: 'welcome' | 'timeline' | 'project' | 'traits' | 'launch' | 'badges'; part?: PortfolioPart; count?: number; filter?: string }
/** One portfolio item that counts toward a step; `hidden` only reaches the learner. */
export interface PortfolioStepItem { key: string; title: string; subtitle: string; summary: string; date: string; image_url: string; detail: string[]; hidden?: boolean }
export interface DecisionOption { key: string; label: string }
export interface DecisionConfig { question?: string; options: DecisionOption[]; multiple?: boolean; allow_other?: boolean }
export interface ExploreConfig { question?: string; suggestions?: Array<{ resource_uuid: string; title?: string }>; ratings?: boolean }
/** Resources to check out: `required` of them opened finishes a learner step (0 or none: all). */
export interface ResourcesConfig { resources: Array<{ resource_uuid: string; title?: string }>; required?: number }
/** A Resources step's resource as its card shows it (from the step's `reference`). */
export interface StepResourceCard { resource_uuid: string; title: string; url: string; description?: string; resource_type?: string; provider_name?: string; cover_image_url?: string; estimated_time?: number | null; missing?: boolean }
export type RoutineCadence = 'daily' | 'weekly' | 'monthly'
export type RoutineActionKind = 'list' | 'number' | 'check'
/** What each time asks for: `target` named items, one number per series, or just doing it. */
export interface RoutineAction { kind: RoutineActionKind; target?: number; label?: string; unit?: string; series?: string[] }
/** Weekly days run 0 (Sunday) to 6; monthly days 1 to 31; daily has none. */
export interface RoutineConfig { cadence: RoutineCadence; days: number[]; action: RoutineAction }
export interface RoutinePeriod { start: string; count: number; done: number; wanted: number; values: Record<string, number> }

export type StepPartKind = 'file' | 'photo' | 'text' | 'check' | 'date'
/** One thing a step asks for (PN-10): files or photos (at least `min`), a written answer, a checkbox or the due date. */
export interface StepPart { key: string; kind: StepPartKind; label: string; required?: boolean; min?: number; accepts?: Array<'document' | 'image' | 'video' | 'link'>; max_words?: number | null }
export interface StepLookAt { kind: 'link' | 'resource'; title?: string; url?: string; resource_uuid?: string | null }
/** What the move to one step kind changed on a template step (PB-41), until a builder confirms it. */
export interface StepMoved { from_type: string; changes: string[] }
export interface StepKindConfig { icon?: string | null; parts: StepPart[]; outcome?: { kind: 'project' | 'experience' } | null; look_at?: StepLookAt[]; due_date?: string | null; moved?: StepMoved | null }
/** Where a done step went in the learner's portfolio (PN-34). */
export interface StepSent { kind: 'project' | 'experience'; item_uuid: string; title: string; target: 'new' | 'existing'; at: string }
/** What putting a done step in the portfolio starts from (PN-32) and what it can go into (PN-31). */
export interface StepPortfolioDraft { kind: 'project' | 'experience'; title: string; writeup: string; media: Array<{ asset_uuid: string; name: string; url: string; media_type: string }>; existing: Array<{ uuid: string; title: string }>; sent: StepSent | null }
export interface StepPortfolioSend { target: 'new' | 'existing'; item_uuid?: string | null; title?: string; writeup?: string; asset_uuids: string[] }
export type CompleteKind = 'plan' | 'portfolio' | 'phase'
/** Finished on its own when the app sees it done (PB-32): another plan, portfolio items or the phase. */
export type PhaseTarget = 'budget' | 'resources' | 'next_phase'
export interface CompleteConfig { kind: CompleteKind; template_uuid?: string | null; part?: PortfolioPart | null; target?: PhaseTarget | null; count?: number; only_new?: boolean; coach_note?: string; moved?: StepMoved | null }
/** What the learner saved before their step moved to one step kind, kept read-only (PB-42). */
export interface KeptAnswer { from_type: string; submission: Record<string, unknown>; answer: string }

export interface StepConfigs {
  step: StepKindConfig
  complete: CompleteConfig
  task: TaskConfig
  upload: UploadConfig
  write: WriteConfig
  activity: ActivityConfig
  event: EventConfig
  badge: BadgeConfig
  portfolio: PortfolioConfig
  decision: DecisionConfig
  routine: RoutineConfig
  explore: ExploreConfig
  resources: ResourcesConfig
}

export type StepResult =
  | { kind: 'items'; items: Array<{ title: string; url: string; done: boolean }> }
  | { kind: 'files'; files: Array<{ slot: string | null; title: string; url: string; asset_id: number | null }> }
  | { kind: 'text'; text: string }
  | { kind: 'rsvp'; rsvp: 'yes' | 'no' | 'maybe' }
  | { kind: 'choice'; choices: string[]; reason: string }
  | { kind: 'explore'; answer: string; count: number; thumbs: Array<{ kind: string; title: string; url: string; image: string }> }
  | { kind: 'resources'; opened: number; total: number; needed: number; notes: number }
  | { kind: 'routine'; current: string; done: number; wanted: number; streak: number; total: number; periods: RoutinePeriod[] }

export interface StepEntry {
  entry_uuid: string
  kind: EntryKind
  slot: string | null
  title: string
  url: string
  asset_id: number | null
  resource_uuid: string | null
  note: string
  done: boolean
  /** Routines: the trigger the entry was logged for. */
  period_start: string | null
  data: Record<string, unknown>
  creation_date: string
}

export type LockReason =
  | { kind: 'after'; step_uuid: string; title: string }
  | { kind: 'closed'; date: string }
  | { kind: 'held' }
  | { kind: 'opens'; date: string }
  | { kind: 'stage'; title: string; date: string | null }

export interface FeedbackItem {
  message: string
  user_id: number | null
  created_at: string
}

export interface Step<T extends StepTypeKey = StepTypeKey> {
  step_uuid: string
  stage_uuid: string | null
  position: number
  type: T
  title: string
  description: string
  config: StepConfigs[T]
  materials: Array<Record<string, unknown>>
  completed_by: StepCompleter
  review_required: boolean
  start_date: string | null
  /** Its own open and close dates; without them it opens and closes with its stage. */
  due_date: string | null
  held: boolean
  after_step_uuids: string[]
  requirement_links: Array<{ node_uuid: string; code?: string; title?: string; framework_uuid?: string }>
  status: StepStatus
  locked: boolean
  locked_reason: LockReason | null
  state: NodeState
  fraction: number
  result: StepResult | null
  submission: Record<string, any>
  answer: string
  learner_note: string
  reviewer_note: string
  feedback_history: FeedbackItem[]
  completed_at: string | null
  completion_method: CompletionMethod | null
  entries: StepEntry[]
  /** The viewer can rewrite or delete it: on a learner's own goal, only the steps they made (PN-20). */
  can_change?: boolean
  /** On a plan from an organization: who is reviewing a step waiting on review (PN-52), and who sent one back (PN-51). */
  reviewer?: { name: string } | null
  sent_back_by?: { name: string } | null
  /** What an activity, badge or portfolio step points at, for its card. */
  reference?: { title?: string; thumbnail_image?: string | null; template_uuid?: string; badge?: BadgeSummary | null; activity_uuid?: string; page_count?: number; resources?: StepResourceCard[]; look_at?: Array<Partial<StepResourceCard> & { title: string; url: string; opened?: boolean; opened_at?: string | null }>
    /** A scored activity step: the learner's score, the best one and the tries left (PN-62). */
    result?: ActivityStepResult | null
    /** A built-in activity step the learner already has a result for (PN-79): that result, to keep or take again. */
    builtin?: 'interest_quiz' | 'picture_sort' | 'pathway_profiler'
    kept_result?: { kind: string; result: { result_uuid: string; kind: any; name: string; summary: string; data: Record<string, any>; taken_on?: string | null; source: string; visibility?: string } } | null
    /** A counting portfolio step: what it needs and the items that count. */
    part?: PortfolioPart; filter?: string | null; needed?: number; have?: number; items?: PortfolioStepItem[]
    /** A Complete… step on the phase: what of the phase it waits on and which phase that is. */
    target?: PhaseTarget | null; phase_id?: string | null; phase_title?: string
    /** A Complete… step on another plan (PB-35, PB-37): who offers it, what it takes, and the learner's own goal for it once started. */
    offered_by?: string; can_start?: boolean; stages?: Array<{ title: string; steps: number }>; weeks?: number
    goal?: { goal_uuid: string; done: number; total: number; stage_index: number; stage_count: number; stage_title: string } | null } | null
  // Staff only.
  reviewer_guidance?: string
  staff_notes?: FeedbackItem[]
}

/** How a learner did on a scored activity step: the best score counts, and they retry while tries remain (PN-62). */
export interface ActivityStepResult {
  score_percent: number
  best_score_percent: number
  pass_mark: number
  passed: boolean
  show_score: boolean
  /** Partway through another try: it already counts toward tries_used. */
  retrying: boolean
  tries_used: number
  tries_left: number | null
  max_tries: number | null
  can_retry: boolean
}

export interface Stage {
  stage_uuid: string
  position: number
  title: string
  description: string
  timing: string
  /** What reaching the end of the stage looks like. */
  milestone: string
  start_date: string | null
  /** The day before the next stage starts, else the goal's target date. */
  end_date: string | null
  steps: Step[]
  /** Steps not done yet; the stage can be finished at 0 (PN-40). */
  to_go?: number
  /** When the learner finished the stage. */
  finished_at?: string | null
}

/** One thing a finished stage made (PN-41): a portfolio item its steps went into, or a step's photos and files. */
export interface StageMade { kind: 'project' | 'experience' | 'files'; title: string; item_uuid: string | null; step_uuid: string; line: string }
/** A finished stage's celebration (PN-41). */
export interface StageSummary {
  stage_uuid: string; number: number; title: string; milestone: string; finished_at: string | null
  steps: number; days: number; outcomes: number; made: StageMade[]
  next: { stage_uuid: string; number: number; title: string } | null
}

/** The marks a learner can give their own goal (the API's GOAL_ICONS). */
export type GoalIcon = 'target' | 'book' | 'briefcase' | 'graduation' | 'heart' | 'dumbbell' | 'palette' | 'music' | 'code' | 'leaf' | 'home' | 'rocket'
  | 'wallet' | 'compass' | 'calendar' | 'star' | 'flag' | 'chat'

/** A plan's cover: its image, else its icon on its color (a planColors key); the web picks for plans without them. */
export interface PlanCover { thumbnail_image: string; icon?: GoalIcon | null; color?: string | null }

/** A date or ordering in a plan that can't all come true; the API's schedule.conflicts. */
export interface ScheduleWarning {
  kind: 'stage_order' | 'step_dates' | 'step_before_stage' | 'step_after_stage' | 'waits_on_later' | 'closes_before_wait'
  message: string
  stage_uuid: string | null
  step_uuid: string | null
}

export interface Goal {
  goal_uuid: string
  title: string
  /** Set up without a name: the title is a stand-in and the page asks for one (New goal round 1). */
  unnamed?: boolean
  description: string
  icon?: GoalIcon | null
  ownership: GoalOwnership
  source: GoalSource
  status: GoalStatus
  org_id: number | null
  start_date: string | null
  target_date: string | null
  finished_at: string | null
  finish: { reached?: 'yes' | 'partly' | 'changed'; what_happened?: string; renamed_from?: string }
  owner: PersonSummary | null
  subject: PersonSummary | null
  capabilities: string[]
  progress: { done: number; total: number }
  /** The badge finishing it earns (null: none). */
  badge?: BadgeSummary | null
  stages: Stage[]
  unstaged_steps: Step[]
  /** The stage the goal is on: the last whose start date has arrived, else the first. */
  current_stage_uuid?: string | null
  schedule_warnings?: ScheduleWarning[]
}

export interface GoalSummary {
  goal_uuid: string
  title: string
  /** Set up without a name: left out of the phase's goals stack until it's named. */
  unnamed?: boolean
  icon?: GoalIcon | null
  ownership: GoalOwnership
  source: GoalSource
  status: GoalStatus
  target_date: string | null
  /** waiting_review: steps handed in and waiting on review (not done, and not on the learner either). */
  progress: { done: number; total: number; waiting_review?: number }
  /** The first step still on the learner, in goal order: not done and not handed in. */
  next_step?: string | null
  is_subject: boolean
  badge?: BadgeSummary | null
  /** Coach's open notes on the goal (the owner's own). */
  coach_notes?: number
  [key: string]: unknown
}

export const goalSteps = (goal: Goal): Step[] => [...goal.stages.flatMap((stage) => stage.steps), ...goal.unstaged_steps]

export const can = (goal: Pick<Goal, 'capabilities'> | undefined, capability: string) => !!goal?.capabilities.includes(capability)

// Template documents (admin and the connector).

export interface TemplateStep<T extends StepTypeKey = StepTypeKey> {
  key?: string
  type: T
  title: string
  description?: string
  config: StepConfigs[T]
  materials?: Array<Record<string, unknown>>
  completed_by: StepCompleter
  review_required?: boolean
  reviewer_guidance?: string
  /** For staff running the step, like a lesson plan. Learners never see it. */
  staff_guide?: string
  /** Files and links only staff see: a lesson packet, slides, an answer key. */
  staff_materials?: StepMaterial[]
  after?: string[]
  due_week?: number | null
  requirement_node_uuids?: string[]
}

/** A file or link on a step: learners' materials, or the staff guide's. */
export interface StepMaterial {
  kind: 'link' | 'file' | 'resource'
  title?: string
  url?: string
  asset_uuid?: string
  resource_uuid?: string
  media_type?: string
}

export interface TemplateStage {
  key?: string
  title: string
  description?: string
  timing?: string
  duration_weeks?: number | null
  steps: TemplateStep[]
}

export interface TemplateRole {
  key: string
  name: string
  capabilities: string[]
  grantable_role_keys: string[]
}

export interface TemplateDocument {
  format: 'launch-lms.goal-template'
  format_version: 1
  template: { title: string; description?: string; instructions?: string }
  roles?: { definitions: TemplateRole[]; subject_role_key: string; staff_role_key: string } | null
  stages: TemplateStage[]
  /** The badge learners earn by finishing the plan; the plan supplies its name, image, description and criteria. */
  badge?: TemplateBadge | null
}

export interface TemplateVersion {
  version_uuid: string
  number: number
  /** "2.1.0": strictly increasing per template; null only on very old private versions. */
  semver: string | null
  note: string
  restored_from_number: number | null
  published_at: string | null
  published_by_user_id: number | null
  live: boolean
}

export interface GoalTemplate extends PlanCover {
  template_uuid: string
  org_id: number
  title: string
  description: string
  status: 'draft' | 'active' | 'archived'
  system_type: string | null
  etag: string
  published_version: number | null
  /** The version new assignments and starts get; null when the plan is inactive (or never published). */
  live_version?: TemplateVersion | null
  /** The open draft, if any; ``implicit`` for edits made before drafts were explicit. */
  draft?: TemplateDraft | null
  has_unpublished_changes: boolean
  update_date: string
  document?: TemplateDocument
  /** The live version's document, for showing the live plan while a draft is open. */
  live_document?: TemplateDocument | null
  versions?: TemplateVersion[]
  [key: string]: unknown
}

export interface TemplateDraft {
  semver: string
  note: string
  base_version_uuid: string | null
  started_at: string | null
  started_by_user_id: number | null
  implicit: boolean
}
