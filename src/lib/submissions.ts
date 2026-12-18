/**
 * Submissions work like pull requests against a team's datasets ("main").
 * A submission bundles proposed creates, updates and deletes. Each update or
 * delete records the version it started from, so the database can tell when
 * main has moved on (out of date) and the app can merge field by field.
 */
import { supabase } from '@/lib/supabase'
import { getDataset, type Dataset, type DatasetType } from '@/lib/datasets'
import { getVersion, getVersionByNumber, latestVersion, versionContent, versionFromSubmission } from '@/lib/versions'
import { describePath } from '@/lib/json-diff'
import { mergeJson, type MergeConflict, type Resolution } from '@/lib/json-diff'
import type { DataIssue } from '@/lib/dataset-checks'
import { useSessionStore } from '@/state/session'

function db() {
  if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  return supabase
}
function me(): string {
  const id = useSessionStore.getState().session?.user.id
  if (!id) throw new Error('Sign in first.')
  return id
}

export type SubmissionStatus = 'draft' | 'open' | 'merged' | 'closed'
export type ChangeAction = 'create' | 'update' | 'delete'
export type Verdict = 'comment' | 'approve' | 'request_changes'

export interface Submission {
  id: string
  team_id: string
  title: string
  description: string | null
  status: SubmissionStatus
  created_by: string
  created_at: string
  updated_at: string
  merged_by: string | null
  merged_at: string | null
}
export interface SubmissionChange {
  id: string
  submission_id: string
  dataset_id: string
  dataset_type: DatasetType
  action: ChangeAction
  base_version_id: string | null
  name: string | null
  description: string | null
  payload: Record<string, unknown> | null
  /** Set when merged: what a deleted dataset held, so a revert can recreate it. */
  deleted_snapshot?: { name: string; description: string | null; payload: Record<string, unknown> } | null
  updated_at: string
}
export interface SubmissionReview {
  id: string
  submission_id: string
  reviewer: string
  reviewer_email: string | null
  verdict: Verdict
  body: string | null
  dataset_id: string | null
  created_at: string
}
export interface CheckResult { mergeable: boolean; issues: DataIssue[]; checked_at: string }
export interface MissingSignoff { dataset_id: string; name: string; owner: string; owner_email: string | null }
export interface ReviewState {
  /** Current approvals from teammates other than the author. */
  approvals: number
  /** Approvals given before the latest edit to the changes; they no longer count. */
  stale_approvals: number
  changes_requested: number
  /** Changed datasets still waiting for their owner's or an admin's approval. */
  missing_signoff: MissingSignoff[]
}

export async function listSubmissions(filter: { status?: SubmissionStatus | SubmissionStatus[]; teamId?: string; mine?: boolean } = {}): Promise<Submission[]> {
  let q = db().from('submissions').select('*').order('updated_at', { ascending: false })
  if (filter.status) q = q.in('status', Array.isArray(filter.status) ? filter.status : [filter.status])
  if (filter.teamId) q = q.eq('team_id', filter.teamId)
  if (filter.mine) q = q.eq('created_by', me())
  const { data, error } = await q
  if (error) throw error
  return data as Submission[]
}

export async function getSubmission(id: string): Promise<Submission | undefined> {
  const { data, error } = await db().from('submissions').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as Submission | null) ?? undefined
}

export async function createSubmission(teamId: string, title: string, description?: string): Promise<Submission> {
  const { data, error } = await db().from('submissions')
    .insert({ team_id: teamId, title: title.trim(), description: description?.trim() || null, created_by: me() })
    .select().single()
  if (error) throw error
  return data as Submission
}

export async function updateSubmission(id: string, patch: Partial<Pick<Submission, 'title' | 'description' | 'status'>>): Promise<void> {
  const { error } = await db().from('submissions').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

export async function listChanges(submissionId: string): Promise<SubmissionChange[]> {
  const { data, error } = await db().from('submission_changes').select('*')
    .eq('submission_id', submissionId).order('updated_at')
  if (error) throw error
  return data as SubmissionChange[]
}

export async function getChange(submissionId: string, datasetId: string): Promise<SubmissionChange | undefined> {
  const { data, error } = await db().from('submission_changes').select('*')
    .eq('submission_id', submissionId).eq('dataset_id', datasetId).maybeSingle()
  if (error) throw error
  return (data as SubmissionChange | null) ?? undefined
}

type ChangeInput = Omit<SubmissionChange, 'id' | 'updated_at' | 'deleted_snapshot'>
export async function saveChange(change: ChangeInput): Promise<void> {
  const { error } = await db().from('submission_changes')
    .upsert(change, { onConflict: 'submission_id,dataset_id' })
  if (error) throw error
}

export async function removeChange(id: string): Promise<void> {
  const { error } = await db().from('submission_changes').delete().eq('id', id)
  if (error) throw error
}

/** Draft and open submissions (visible to the viewer) that touch a dataset. */
export async function listOpenSubmissionsForDataset(datasetId: string): Promise<(Submission & { action: ChangeAction })[]> {
  const { data, error } = await db().from('submission_changes')
    .select('action, submission:submissions!inner(*)')
    .eq('dataset_id', datasetId).in('submission.status', ['draft', 'open'])
  if (error) throw error
  return (data as unknown as { action: ChangeAction; submission: Submission }[])
    .map(r => ({ ...r.submission, action: r.action }))
}

export async function listReviews(submissionId: string): Promise<SubmissionReview[]> {
  const { data, error } = await db().from('submission_reviews').select('*')
    .eq('submission_id', submissionId).order('created_at')
  if (error) throw error
  return data as SubmissionReview[]
}

export async function addReview(submissionId: string, verdict: Verdict, body: string, datasetId?: string): Promise<void> {
  const { error } = await db().from('submission_reviews').insert({
    submission_id: submissionId, reviewer: me(), verdict, body: body.trim() || null, dataset_id: datasetId ?? null,
  })
  if (error) throw error
}

export async function checkSubmission(id: string): Promise<CheckResult> {
  const { data, error } = await db().rpc('check_submission', { p_submission_id: id })
  if (error) throw error
  return data as CheckResult
}

export async function getReviewState(id: string): Promise<ReviewState> {
  const { data, error } = await db().rpc('submission_review_state', { p_submission_id: id })
  if (error) throw error
  return data as ReviewState
}

/** Move a draft to review. Refused while blocking checks fail. */
export async function submitForReview(id: string): Promise<void> {
  const { error } = await db().rpc('submit_submission', { p_submission_id: id })
  if (error) throw error
}

export async function mergeSubmission(id: string): Promise<void> {
  const { error } = await db().rpc('merge_submission', { p_submission_id: id })
  if (error) throw error
}

/**
 * Propose a change to a team dataset. Reuses an open submission when given,
 * otherwise opens a new one. Returns the submission ID.
 */
export async function proposeChange(opts: {
  teamId: string
  submissionId?: string
  newTitle?: string
  datasetId: string
  type: DatasetType
  action: ChangeAction
  baseVersionId?: string | null
  name?: string
  description?: string | null
  payload?: Record<string, unknown>
}): Promise<string> {
  const submissionId = opts.submissionId ??
    (await createSubmission(opts.teamId, opts.newTitle?.trim() || defaultTitle(opts.action, opts.name))).id
  let base = opts.baseVersionId ?? null
  if (opts.action !== 'create' && !base) {
    const existing = await getChange(submissionId, opts.datasetId)
    base = existing?.base_version_id ?? (await latestVersion(opts.datasetId))?.id ?? null
  }
  await saveChange({
    submission_id: submissionId, dataset_id: opts.datasetId, dataset_type: opts.type, action: opts.action,
    base_version_id: opts.action === 'create' ? null : base,
    name: opts.action === 'delete' ? null : opts.name ?? null,
    description: opts.action === 'delete' ? null : opts.description ?? null,
    payload: opts.action === 'delete' ? null : opts.payload ?? null,
  })
  return submissionId
}

function defaultTitle(action: ChangeAction, name?: string) {
  const verb = action === 'create' ? 'Add' : action === 'delete' ? 'Delete' : 'Update'
  return `${verb} ${name ?? 'dataset'}`
}

export interface RebasePlan {
  change: SubmissionChange
  main: Dataset
  latestVersionId: string
  merged: { name: string; description: string | null; payload: Record<string, unknown> }
  conflicts: MergeConflict[]
}

/**
 * "Update from main": three-way merge of the proposed change with everything
 * merged into main since the change's base version.
 */
export async function planRebase(change: SubmissionChange, resolutions: Record<string, Resolution> = {}): Promise<RebasePlan> {
  if (change.action === 'create') throw new Error('New datasets have nothing to update from.')
  const main = await getDataset(change.dataset_id)
  if (!main) throw new Error('This dataset was deleted from main. Remove the change from the submission.')
  const latest = await latestVersion(change.dataset_id)
  if (!latest) throw new Error('No version history is available for this dataset.')
  const base = change.base_version_id ? await getVersion(change.base_version_id) : undefined
  const theirs = versionContent(main)
  if (change.action === 'delete') {
    return { change, main, latestVersionId: latest.id, merged: theirs, conflicts: [] }
  }
  const ours = { name: change.name ?? '', description: change.description, payload: change.payload ?? {} }
  // Without a base (its history row was removed), every differing field is a conflict.
  const result = mergeJson(base ? versionContent(base) : ({} as typeof ours), ours, theirs, resolutions)
  return { change, main, latestVersionId: latest.id, merged: result.merged, conflicts: result.conflicts }
}

export async function applyRebase(plan: RebasePlan): Promise<void> {
  if (plan.conflicts.length) throw new Error('Resolve every conflict first.')
  const c = plan.change
  await saveChange({
    submission_id: c.submission_id, dataset_id: c.dataset_id, dataset_type: c.dataset_type, action: c.action,
    base_version_id: plan.latestVersionId,
    name: c.action === 'delete' ? null : plan.merged.name,
    description: c.action === 'delete' ? null : plan.merged.description,
    payload: c.action === 'delete' ? null : plan.merged.payload,
  })
}

export interface RevertResult { submissionId: string; skipped: string[]; keptNewer: string[] }

/**
 * Open a submission that undoes a merged one, like `git revert`:
 * - an update is reversed field by field, so later work on other fields stays;
 *   fields changed again after the merge keep their newer value and are listed;
 * - a created dataset is proposed for deletion;
 * - a deleted dataset is recreated from the snapshot taken when it was merged.
 * The revert is an ordinary submission: it is checked and reviewed before merging.
 */
export async function revertSubmission(original: Submission): Promise<RevertResult> {
  if (original.status !== 'merged') throw new Error('Only merged submissions can be reverted.')
  const changes = await listChanges(original.id)
  const skipped: string[] = [], keptNewer: string[] = []
  const planned: ChangeInput[] = []
  for (const c of changes) {
    const label = c.name ?? c.deleted_snapshot?.name ?? c.dataset_id
    if (c.action === 'delete') {
      if (!c.deleted_snapshot) { skipped.push(`${label}: no snapshot was kept when it was deleted`); continue }
      if (await getDataset(c.dataset_id)) { skipped.push(`${label}: it already exists again`); continue }
      planned.push({ submission_id: '', dataset_id: c.dataset_id, dataset_type: c.dataset_type, action: 'create',
        base_version_id: null, ...c.deleted_snapshot })
      continue
    }
    const current = await getDataset(c.dataset_id)
    const latest = current && await latestVersion(c.dataset_id)
    if (!current || !latest) { skipped.push(`${label}: it has been deleted since`); continue }
    if (c.action === 'create') {
      planned.push({ submission_id: '', dataset_id: c.dataset_id, dataset_type: c.dataset_type, action: 'delete',
        base_version_id: latest.id, name: null, description: null, payload: null })
      continue
    }
    const merged = await versionFromSubmission(c.dataset_id, original.id)
    const before = merged && await getVersionByNumber(c.dataset_id, merged.version_no - 1)
    if (!merged || !before) { skipped.push(`${label}: its history before the merge is not available`); continue }
    // Undo merged→before on top of current; where current moved on, keep current.
    const first = mergeJson(versionContent(merged), versionContent(before), versionContent(current))
    const resolutions = Object.fromEntries(first.conflicts.map(x => [x.path, 'theirs' as const]))
    keptNewer.push(...first.conflicts.map(x => `${label}: ${describePath(x.path)}`))
    const { merged: content } = mergeJson(versionContent(merged), versionContent(before), versionContent(current), resolutions)
    planned.push({ submission_id: '', dataset_id: c.dataset_id, dataset_type: c.dataset_type, action: 'update',
      base_version_id: latest.id, name: content.name, description: content.description, payload: content.payload })
  }
  if (!planned.length) throw new Error(`Nothing can be reverted. ${skipped.join('; ')}`)
  const notes = [`Reverts "${original.title}".`]
  if (keptNewer.length) notes.push(`Changed again after the merge, so left as they are now:\n- ${keptNewer.join('\n- ')}`)
  if (skipped.length) notes.push(`Not reverted:\n- ${skipped.join('\n- ')}`)
  const sub = await createSubmission(original.team_id, `Revert: ${original.title}`.slice(0, 300), notes.join('\n\n'))
  for (const change of planned) await saveChange({ ...change, submission_id: sub.id })
  return { submissionId: sub.id, skipped, keptNewer }
}

export function submissionErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') return err.message
  return 'Something went wrong.'
}
