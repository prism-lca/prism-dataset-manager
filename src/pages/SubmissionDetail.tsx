import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { GitMerge, RefreshCw, Send, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { FieldDiff, Clip } from '@/components/review/field-diff'
import { IssueList } from '@/components/review/issue-list'
import { CheckBadge, ReviewBadge } from '@/pages/SubmissionList'
import { DATASET_TYPES, getDataset, getDatasetTypeInfo, type Dataset } from '@/lib/datasets'
import { completenessIssues, summarize, type DataIssue } from '@/lib/dataset-checks'
import { describePath, type Resolution } from '@/lib/json-diff'
import { getVersion, versionContent, type DatasetVersion } from '@/lib/versions'
import {
  addReview, applyRebase, checkSubmission, getReviewState, getSubmission, listChanges, listReviews,
  mergeSubmission, planRebase, removeChange, revertSubmission, submissionErrorMessage, submitForReview, updateSubmission,
  type CheckResult, type RebasePlan, type ReviewState, type Submission, type SubmissionChange,
  type SubmissionReview, type Verdict,
} from '@/lib/submissions'
import { listKnownMembers, type TeamMember } from '@/lib/teams'
import { useSessionStore } from '@/state/session'
import { teamName, useTeamsStore } from '@/state/teams'

const RECHECK_MS = 30_000

interface ChangeContext { base?: DatasetVersion; main?: Dataset }

export function SubmissionDetail() {
  const { id } = useParams<{ id: string }>()
  const session = useSessionStore(s => s.session)
  const teams = useTeamsStore(s => s.teams)
  const roles = useTeamsStore(s => s.roles)
  const navigate = useNavigate()
  const [submission, setSubmission] = useState<Submission | null>()
  const [changes, setChanges] = useState<SubmissionChange[]>([])
  const [context, setContext] = useState<Record<string, ChangeContext>>({})
  const [reviews, setReviews] = useState<SubmissionReview[]>([])
  const [check, setCheck] = useState<CheckResult | 'error'>()
  const [reviewState, setReviewState] = useState<ReviewState>()
  const [members, setMembers] = useState<Map<string, TeamMember>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const runChecks = useCallback(async () => {
    if (!id) return
    try { setCheck(await checkSubmission(id)) } catch { setCheck('error') }
    getReviewState(id).then(setReviewState).catch(() => {})
  }, [id])

  const load = useCallback(async () => {
    if (!id) return
    const s = await getSubmission(id)
    setSubmission(s ?? null)
    if (!s) return
    const [cs, rs] = await Promise.all([listChanges(id), listReviews(id)])
    setChanges(cs); setReviews(rs)
    const entries = await Promise.all(cs.map(async c => [c.id, {
      base: c.base_version_id ? await getVersion(c.base_version_id) : undefined,
      main: c.action === 'create' ? undefined : await getDataset(c.dataset_id),
    }] as const))
    setContext(Object.fromEntries(entries))
    await runChecks()
  }, [id, runChecks])

  useEffect(() => {
    load().catch(e => setError(submissionErrorMessage(e)))
    listKnownMembers().then(setMembers).catch(() => {})
  }, [load])

  // Flag discrepancies as main moves on: re-check periodically and on focus.
  useEffect(() => {
    if (submission?.status !== 'open') return
    const timer = window.setInterval(runChecks, RECHECK_MS)
    window.addEventListener('focus', runChecks)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', runChecks) }
  }, [submission?.status, runChecks])

  const nameOf = useCallback((datasetId: string) => {
    const c = changes.find(x => x.dataset_id === datasetId)
    return c?.name ?? (c && context[c.id]?.main?.name) ?? undefined
  }, [changes, context])

  const localIssues = useMemo<DataIssue[]>(() => changes.filter(c => c.action !== 'delete' && c.payload)
    .flatMap(c => completenessIssues(c.dataset_type, c.payload).map(i => ({ ...i, dataset_id: c.dataset_id }))), [changes])

  if (!session) return <Navigate to="/sign-in" replace />
  if (submission === undefined) return error ? <p role="alert" className="text-destructive">{error}</p> : null
  if (submission === null) return <p className="text-muted-foreground">Submission not found, or you are not in its team.</p>

  const userId = session.user.id
  const isAuthor = submission.created_by === userId
  const isOpen = submission.status === 'open'
  const isDraft = submission.status === 'draft'
  const isActive = isOpen || isDraft
  const isAdmin = roles[submission.team_id] === 'admin'
  const lastChangeAt = changes.reduce((m, c) => c.updated_at > m ? c.updated_at : m, '')
  const signoffNeeded = new Map((reviewState?.missing_signoff ?? []).map(m => [m.dataset_id, m]))
  // Datasets the viewer can sign off: ones they own, or all of them as an admin.
  const canSignOff = !isAuthor && changes.some(c => c.action !== 'create' &&
    (isAdmin || context[c.id]?.main?.created_by === userId))
  // Revert: admins, or the owner of every dataset the submission touched.
  const canRevert = isAdmin || (changes.length > 0 && changes.every(c => c.action !== 'delete' &&
    (c.action === 'create' ? submission.created_by === userId : context[c.id]?.main?.created_by === userId)))
  const serverIssues = check && check !== 'error' ? check.issues : []
  const allIssues = [...serverIssues, ...localIssues]
  const outOfDate = new Set(serverIssues.filter(i => i.code === 'out_of_date' || i.code === 'dataset_missing').map(i => i.dataset_id))
  const counts = summarize(allIssues)
  const who = (u: string | null) => !u ? 'unknown' : u === userId ? 'you' : members.get(u)?.email ?? 'a teammate'

  const blockers: string[] = []
  if (!isOpen) blockers.push(`This submission is ${submission.status}.`)
  if (!changes.length) blockers.push('There are no changes to merge.')
  if (check === 'error' || !check) blockers.push('Checks have not completed.')
  else if (!check.mergeable) blockers.push('Blocking checks must be fixed.')
  if (!reviewState?.approvals) blockers.push('A teammate other than the author must approve.')
  if (reviewState?.stale_approvals) blockers.push(`${reviewState.stale_approvals} approval(s) were given before the latest edit and must be renewed.`)
  for (const m of reviewState?.missing_signoff ?? []) blockers.push(`"${m.name}" needs sign-off from its owner (${who(m.owner)}) or a team admin.`)
  if (reviewState?.changes_requested) blockers.push('A reviewer has requested changes.')
  const submitBlockers: string[] = []
  if (!changes.length) submitBlockers.push('Add at least one change.')
  if (check === 'error' || !check) submitBlockers.push('Checks have not completed.')
  else if (!check.mergeable) submitBlockers.push('Fix the blocking checks above.')

  async function act(action: () => Promise<void>) {
    setBusy(true); setError(null)
    try { await action(); await load() } catch (e) { setError(submissionErrorMessage(e)) } finally { setBusy(false) }
  }

  return <div className="mx-auto flex max-w-5xl flex-col gap-4">
    <Link to="/submissions" className="text-sm text-muted-foreground hover:underline">← Back to submissions</Link>
    <SubmissionHeader submission={submission} team={teamName(teams, submission.team_id)} author={who(submission.created_by)}
      mergedBy={who(submission.merged_by)} canEdit={isAuthor && submission.status !== 'merged'} onSave={patch => act(() => updateSubmission(submission.id, patch))} />

    {isDraft && <Card className="border-dashed">
      <CardContent className="flex flex-wrap items-center gap-3 pt-6">
        <div className="flex-1 text-sm">
          <strong>Draft.</strong> Teammates can see and comment on it, but it cannot be reviewed or merged until it is submitted.
          {isAuthor && submitBlockers.length > 0 && <ul className="mt-1 text-xs text-muted-foreground">{submitBlockers.map(b => <li key={b}>• {b}</li>)}</ul>}
        </div>
        {isAuthor && <Button disabled={busy || submitBlockers.length > 0} onClick={() => act(() => submitForReview(submission.id))}>
          <Send className="size-4" />Submit for review
        </Button>}
      </CardContent>
    </Card>}

    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>Checks</CardTitle>
        <div className="flex items-center gap-3">
          {isActive && <CheckBadge result={check} />}
          {check && check !== 'error' && <span className="text-xs text-muted-foreground">checked {new Date(check.checked_at).toLocaleTimeString()}</span>}
          {isActive && <Button size="sm" variant="outline" onClick={runChecks}><RefreshCw className="size-3.5" />Re-run</Button>}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {isActive ? <>
          <p className="text-sm text-muted-foreground">
            Checked against the team's current data every {RECHECK_MS / 1000} seconds while this page is open.
            {' '}{counts.errors} blocking · {counts.warnings} warning{counts.warnings === 1 ? '' : 's'}.
          </p>
          {check === 'error' ? <p className="text-sm text-destructive">Checks could not run. Is the team review migration applied?</p>
            : <IssueList issues={allIssues} datasetName={nameOf} okText="All checks pass. This submission merges cleanly." />}
        </> : <p className="text-sm text-muted-foreground">Checks run only on draft and open submissions.</p>}
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle>Changes ({changes.length})</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        {changes.map(c => <ChangeCard key={c.id} change={c} ctx={context[c.id] ?? {}} submission={submission}
          outOfDate={outOfDate.has(c.dataset_id)} canEdit={isAuthor && isActive} busy={busy}
          owner={context[c.id]?.main ? who(context[c.id]!.main!.created_by) : undefined}
          signoff={isOpen ? signoffNeeded.get(c.dataset_id) && `Needs sign-off from ${who(signoffNeeded.get(c.dataset_id)!.owner)} (owner) or an admin` : undefined}
          onRemove={() => act(() => removeChange(c.id))} onRebased={() => act(async () => {})} />)}
        {!changes.length && <p className="text-sm text-muted-foreground">No changes yet. Edit a team dataset and choose this submission, or add a new dataset below.</p>}
        {isAuthor && isActive && <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Add a new dataset:</span>
          {DATASET_TYPES.map(t => <Button key={t.type} asChild size="xs" variant="outline">
            <Link to={`/open-data/${t.type}/new?team=${submission.team_id}&submission=${submission.id}`}>{t.singular}</Link>
          </Button>)}
        </div>}
      </CardContent>
    </Card>

    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>Review</CardTitle>
        {isOpen && <ReviewBadge state={reviewState} />}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ol className="flex flex-col gap-3">
          {reviews.map(r => <li key={r.id} className="rounded-lg border p-3 text-sm">
            <div className="mb-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
              <strong className="text-foreground">{r.reviewer === userId ? 'you' : r.reviewer_email ?? who(r.reviewer)}</strong>
              <VerdictLabel verdict={r.verdict} />
              {r.verdict === 'approve' && lastChangeAt > r.created_at && <span className="text-amber-700 dark:text-amber-400">(outdated: changes were edited after this)</span>}
              <span>{new Date(r.created_at).toLocaleString()}</span>
              {r.dataset_id && nameOf(r.dataset_id) && <span>on {nameOf(r.dataset_id)}</span>}
            </div>
            {r.body && <p className="whitespace-pre-wrap">{r.body}</p>}
          </li>)}
          {!reviews.length && <p className="text-sm text-muted-foreground">No reviews yet.</p>}
        </ol>
        {isActive && <ReviewComposer isAuthor={isAuthor} commentOnly={isDraft} canSignOff={canSignOff} busy={busy} changes={changes}
          onSubmit={(verdict, body, datasetId) => act(() => addReview(submission.id, verdict, body, datasetId))} />}
      </CardContent>
    </Card>

    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

    <div className="flex flex-wrap items-start gap-3">
      {isOpen && <Button disabled={busy || blockers.length > 0} onClick={() => act(async () => {
        if (!window.confirm('Merge every change in this submission into the team data?')) return
        await mergeSubmission(submission.id)
      })}><GitMerge className="size-4" />Merge into team data</Button>}
      {isAuthor && isOpen && <Button variant="outline" disabled={busy} onClick={() => act(() => updateSubmission(submission.id, { status: 'draft' }))}>Convert to draft</Button>}
      {isAuthor && isActive && <Button variant="outline" disabled={busy} onClick={() => act(() => updateSubmission(submission.id, { status: 'closed' }))}>Close without merging</Button>}
      {submission.status === 'merged' && canRevert && <Button variant="outline" disabled={busy} onClick={async () => {
        if (!window.confirm('Open a new submission that undoes this one? Fields changed again since the merge keep their newer values. Teammates review the revert before it changes anything.')) return
        setBusy(true); setError(null)
        // Not act(): reloading this page after navigating away would race the new page.
        try { navigate(`/submissions/${(await revertSubmission(submission)).submissionId}`) }
        catch (e) { setError(submissionErrorMessage(e)) }
        finally { setBusy(false) }
      }}><Undo2 className="size-4" />Revert this submission</Button>}
      {isAuthor && submission.status === 'closed' && <Button variant="outline" disabled={busy} onClick={() => act(() => updateSubmission(submission.id, { status: 'draft' }))}>Reopen as draft</Button>}
      {submission.status === 'merged' && !canRevert && <p className="text-xs text-muted-foreground">Only a team admin, or the owner of every dataset this changed, can revert it.</p>}
      {isOpen && blockers.length > 0 && <ul className="text-xs text-muted-foreground">{blockers.map(b => <li key={b}>• {b}</li>)}</ul>}
    </div>
  </div>
}

function SubmissionHeader({ submission, team, author, mergedBy, canEdit, onSave }: {
  submission: Submission; team?: string; author: string; mergedBy: string; canEdit: boolean
  onSave: (patch: { title: string; description: string | null }) => void
}) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(submission.title)
  const [description, setDescription] = useState(submission.description ?? '')
  const statusColor = { draft: 'border border-dashed text-muted-foreground', open: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
    merged: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300', closed: 'bg-muted text-muted-foreground' }[submission.status]
  return <Card>
    <CardHeader className="flex flex-row items-start justify-between gap-2">
      <div className="flex flex-col gap-1">
        <CardTitle className="flex items-center gap-2">
          {submission.title}
          <span className={`rounded px-1.5 py-0.5 text-xs font-normal ${statusColor}`}>{submission.status}</span>
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Team {team ?? 'unknown'} · opened by {author} {new Date(submission.created_at).toLocaleString()}
          {submission.merged_at && <> · merged by {mergedBy} {new Date(submission.merged_at).toLocaleString()}</>}
        </p>
      </div>
      {canEdit && !editing && <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Edit details</Button>}
    </CardHeader>
    <CardContent>
      {editing ? <form className="flex flex-col gap-2" onSubmit={e => { e.preventDefault(); onSave({ title, description: description.trim() || null }); setEditing(false) }}>
        <Input aria-label="Title" value={title} onChange={e => setTitle(e.target.value)} required />
        <Textarea aria-label="Description" placeholder="What changed and why" value={description} onChange={e => setDescription(e.target.value)} />
        <div className="flex gap-2"><Button type="submit" size="sm">Save</Button><Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button></div>
      </form> : <p className="whitespace-pre-wrap text-sm">{submission.description || <span className="text-muted-foreground">No description.</span>}</p>}
    </CardContent>
  </Card>
}

function ChangeCard({ change, ctx, submission, outOfDate, canEdit, busy, onRemove, onRebased, signoff, owner }: {
  change: SubmissionChange; ctx: ChangeContext; submission: Submission; outOfDate: boolean; signoff?: string; owner?: string
  canEdit: boolean; busy: boolean; onRemove: () => void; onRebased: () => void
}) {
  const [rebasing, setRebasing] = useState(false)
  const info = getDatasetTypeInfo(change.dataset_type)
  const name = change.name ?? ctx.main?.name ?? change.dataset_id
  const proposed = { name: change.name, description: change.description, payload: change.payload }
  const actionStyle = { create: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
    update: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
    delete: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' }[change.action]
  return <div className="rounded-lg border p-4">
    <div className="flex flex-wrap items-center gap-2">
      <span className={`rounded px-1.5 py-0.5 text-xs ${actionStyle}`}>{change.action}</span>
      <span className="text-xs text-muted-foreground">{info?.singular}</span>
      {ctx.main ? <Link className="font-medium text-primary hover:underline" to={`/open-data/${change.dataset_type}/${change.dataset_id}`}>{name}</Link>
        : <span className="font-medium">{name}</span>}
      {ctx.base && <span className="text-xs text-muted-foreground">from v{ctx.base.version_no}</span>}
      {signoff && <span className="rounded bg-blue-100 px-1.5 py-0.5 text-xs text-blue-800 dark:bg-blue-950 dark:text-blue-300">{signoff}</span>}
      {owner && <span className="text-xs text-muted-foreground">owner: {owner}</span>}
      {outOfDate && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">main changed since</span>}
      <div className="ml-auto flex gap-1">
        {canEdit && outOfDate && ctx.main && <Button size="xs" variant="outline" disabled={busy} onClick={() => setRebasing(true)}>Update from main</Button>}
        {canEdit && change.action !== 'delete' && <Button asChild size="xs" variant="outline">
          <Link to={`/open-data/${change.dataset_type}/${change.dataset_id}/edit?submission=${submission.id}`}>Edit</Link>
        </Button>}
        {canEdit && <Button size="xs" variant="ghost" disabled={busy} onClick={onRemove}>Remove</Button>}
      </div>
    </div>
    <div className="mt-3">
      {change.action === 'delete' ? <p className="text-sm">Deletes this dataset from the team data.</p>
        : <details open={change.action === 'update'}>
          <summary className="cursor-pointer text-sm text-muted-foreground">{change.action === 'create' ? 'Proposed content' : 'What this change does'}</summary>
          <div className="mt-2"><FieldDiff before={ctx.base ? versionContent(ctx.base) : {}} after={proposed} emptyText="No differences from the version it started from." /></div>
        </details>}
      {outOfDate && ctx.base && ctx.main && <details className="mt-2">
        <summary className="cursor-pointer text-sm text-muted-foreground">What changed in main since v{ctx.base.version_no}</summary>
        <div className="mt-2"><FieldDiff before={versionContent(ctx.base)} after={versionContent(ctx.main)} /></div>
      </details>}
    </div>
    {rebasing && <RebasePanel change={change} onDone={() => { setRebasing(false); onRebased() }} onCancel={() => setRebasing(false)} />}
  </div>
}

function RebasePanel({ change, onDone, onCancel }: { change: SubmissionChange; onDone: () => void; onCancel: () => void }) {
  const [resolutions, setResolutions] = useState<Record<string, Resolution>>({})
  const [plan, setPlan] = useState<RebasePlan>()
  const [initialConflicts, setInitialConflicts] = useState<RebasePlan['conflicts']>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    planRebase(change, resolutions).then(p => {
      setPlan(p)
      setInitialConflicts(prev => prev.length ? prev : p.conflicts)
    }).catch(e => setError(submissionErrorMessage(e)))
  }, [change, resolutions])
  if (error) return <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>
  if (!plan) return <p className="mt-3 text-sm text-muted-foreground">Comparing with main…</p>
  return <div className="mt-3 flex flex-col gap-3 rounded-lg border bg-muted/20 p-3">
    {initialConflicts.length === 0
      ? <p className="text-sm">No conflicts. Changes made in main are merged in and your edits are kept.</p>
      : <>
        <p className="text-sm">Main and this submission both changed {initialConflicts.length} field{initialConflicts.length > 1 ? 's' : ''}. Choose which value to keep for each; all other fields merge automatically.</p>
        {initialConflicts.map(c => <div key={c.path} className="rounded border bg-background p-2 text-xs">
          <p className="mb-1 font-mono">{describePath(c.path)}</p>
          <p className="text-muted-foreground">Originally: <Clip value={c.base} /></p>
          <label className="flex items-start gap-2"><input type="radio" name={c.path} checked={resolutions[c.path] === 'ours'} onChange={() => setResolutions(r => ({ ...r, [c.path]: 'ours' }))} />
            <span>Keep this submission's value: <Clip value={c.ours} /></span></label>
          <label className="flex items-start gap-2"><input type="radio" name={c.path} checked={resolutions[c.path] === 'theirs'} onChange={() => setResolutions(r => ({ ...r, [c.path]: 'theirs' }))} />
            <span>Take main's value: <Clip value={c.theirs} /></span></label>
        </div>)}
      </>}
    <div className="flex gap-2">
      <Button size="sm" disabled={plan.conflicts.length > 0} onClick={() => applyRebase(plan).then(onDone).catch(e => setError(submissionErrorMessage(e)))}>
        {plan.conflicts.length ? `Resolve ${plan.conflicts.length} more` : 'Apply update'}
      </Button>
      <Button size="sm" variant="outline" onClick={onCancel}>Cancel</Button>
    </div>
  </div>
}

function ReviewComposer({ isAuthor, commentOnly, canSignOff, busy, changes, onSubmit }: {
  isAuthor: boolean; commentOnly: boolean; canSignOff: boolean; busy: boolean; changes: SubmissionChange[]
  onSubmit: (verdict: Verdict, body: string, datasetId?: string) => void
}) {
  const [body, setBody] = useState('')
  const [datasetId, setDatasetId] = useState('')
  const send = (verdict: Verdict) => { onSubmit(verdict, body, datasetId || undefined); setBody('') }
  return <div className="flex flex-col gap-2">
    <Textarea aria-label="Review comment" placeholder={isAuthor ? 'Reply to reviewers' : 'Leave a review comment'} value={body} onChange={e => setBody(e.target.value)} />
    <div className="flex flex-wrap items-center gap-2">
      {changes.length > 1 && <select aria-label="Comment on dataset" className="h-8 rounded-lg border bg-transparent px-2 text-sm" value={datasetId} onChange={e => setDatasetId(e.target.value)}>
        <option value="">Whole submission</option>
        {changes.map(c => <option key={c.id} value={c.dataset_id}>{c.name ?? c.dataset_id}</option>)}
      </select>}
      <Button size="sm" variant="outline" disabled={busy || !body.trim()} onClick={() => send('comment')}>Comment</Button>
      {!isAuthor && !commentOnly && <>
        <Button size="sm" disabled={busy} onClick={() => send('approve')}>{canSignOff ? 'Approve and sign off' : 'Approve'}</Button>
        <Button size="sm" variant="destructive" disabled={busy || !body.trim()} onClick={() => send('request_changes')}>Request changes</Button>
      </>}
      {isAuthor && <span className="text-xs text-muted-foreground">A teammate must approve, and each changed dataset's owner or an admin must sign off. Authors cannot approve their own submission.</span>}
      {!isAuthor && commentOnly && <span className="text-xs text-muted-foreground">Drafts can be commented on; approval opens once the author submits it.</span>}
    </div>
  </div>
}

function VerdictLabel({ verdict }: { verdict: Verdict }) {
  if (verdict === 'approve') return <span className="text-green-700 dark:text-green-400">approved</span>
  if (verdict === 'request_changes') return <span className="text-amber-700 dark:text-amber-400">requested changes</span>
  return <span>commented</span>
}
