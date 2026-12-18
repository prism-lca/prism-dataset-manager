import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { selectClass } from '@/lib/utils'
import { checkSubmission, createSubmission, getReviewState, listSubmissions, submissionErrorMessage,
  type CheckResult, type ReviewState, type Submission, type SubmissionStatus } from '@/lib/submissions'
import { useSessionStore } from '@/state/session'
import { teamName, useTeamsStore } from '@/state/teams'

export function SubmissionList() {
  const session = useSessionStore(s => s.session)
  const teams = useTeamsStore(s => s.teams)
  const navigate = useNavigate()
  const [status, setStatus] = useState<SubmissionStatus>('open')
  const [rows, setRows] = useState<Submission[] | null>(null)
  const [checks, setChecks] = useState<Record<string, CheckResult | 'error'>>({})
  const [reviews, setReviews] = useState<Record<string, ReviewState>>({})
  const [error, setError] = useState<string | null>(null)
  const [team, setTeam] = useState('')
  const [title, setTitle] = useState('')

  useEffect(() => {
    if (!session) return
    let cancelled = false
    setRows(null)
    listSubmissions({ status }).then(list => {
      if (cancelled) return
      setRows(list)
      // Checks run live, so every open submission's status reflects main right now.
      if (status === 'open' || status === 'draft') for (const s of list) {
        checkSubmission(s.id).then(r => !cancelled && setChecks(c => ({ ...c, [s.id]: r })))
          .catch(() => !cancelled && setChecks(c => ({ ...c, [s.id]: 'error' })))
        getReviewState(s.id).then(r => !cancelled && setReviews(c => ({ ...c, [s.id]: r }))).catch(() => {})
      }
    }).catch(e => !cancelled && setError(submissionErrorMessage(e)))
    return () => { cancelled = true }
  }, [status, session])

  if (!session) return <Navigate to="/sign-in" replace />

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try { navigate(`/submissions/${(await createSubmission(team || teams[0].id, title)).id}`) }
    catch (err) { setError(submissionErrorMessage(err)) }
  }

  return <Card className="mx-auto max-w-5xl">
    <CardHeader><CardTitle>Submissions</CardTitle></CardHeader>
    <CardContent className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Proposed changes to team datasets. Each starts as a draft, is checked against the current team data as it
        changes, is submitted for review once checks pass, needs sign-off from each changed dataset's owner or an
        admin, and merges in one step.
      </p>
      {teams.length === 0 ? <p className="text-sm">You are not in a team yet. <Link className="text-primary underline" to="/teams">Create or join one</Link> to start reviewing.</p>
        : <form onSubmit={handleCreate} className="flex flex-col gap-2 sm:flex-row">
          <select aria-label="Team" className={`${selectClass} sm:w-48`} value={team || teams[0].id} onChange={e => setTeam(e.target.value)}>
            {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <Input aria-label="Submission title" placeholder="New submission title" value={title} onChange={e => setTitle(e.target.value)} required />
          <Button type="submit" disabled={!title.trim()}>New draft</Button>
        </form>}
      <div className="flex gap-2">
        {(['draft', 'open', 'merged', 'closed'] as const).map(s => <Button key={s} size="sm" variant={status === s ? 'default' : 'outline'} onClick={() => setStatus(s)}>
          {s[0].toUpperCase() + s.slice(1)}
        </Button>)}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Table>
        <TableHeader><TableRow>
          <TableHead>Title</TableHead><TableHead>Team</TableHead><TableHead>Updated</TableHead>
          {(status === 'open' || status === 'draft') && <><TableHead>Checks</TableHead><TableHead>Review</TableHead></>}
        </TableRow></TableHeader>
        <TableBody>
          {rows?.map(s => <TableRow key={s.id}>
            <TableCell><Link className="text-primary hover:underline" to={`/submissions/${s.id}`}>{s.title}</Link>
              {s.created_by === session.user.id && <span className="ml-2 text-xs text-muted-foreground">yours</span>}</TableCell>
            <TableCell className="text-muted-foreground">{teamName(teams, s.team_id)}</TableCell>
            <TableCell className="text-muted-foreground">{new Date(s.updated_at).toLocaleString()}</TableCell>
            {(status === 'open' || status === 'draft') && <><TableCell><CheckBadge result={checks[s.id]} /></TableCell>
              <TableCell><ReviewBadge state={reviews[s.id]} /></TableCell></>}
          </TableRow>)}
          {rows?.length === 0 && <TableRow><TableCell colSpan={5} className="text-muted-foreground">No {status} submissions.</TableCell></TableRow>}
          {!rows && <TableRow><TableCell colSpan={5} className="text-muted-foreground">Loading…</TableCell></TableRow>}
        </TableBody>
      </Table>
    </CardContent>
  </Card>
}

export function CheckBadge({ result }: { result?: CheckResult | 'error' }) {
  if (!result) return <span className="text-xs text-muted-foreground">checking…</span>
  if (result === 'error') return <span className="text-xs text-destructive">check failed</span>
  const errors = result.issues.filter(i => i.severity === 'error').length
  const warnings = result.issues.filter(i => i.severity === 'warning').length
  if (errors) return <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800 dark:bg-red-950 dark:text-red-300">{errors} blocking</span>
  return <span className="rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-800 dark:bg-green-950 dark:text-green-300">
    can merge{warnings ? ` · ${warnings} warning${warnings > 1 ? 's' : ''}` : ''}
  </span>
}

export function ReviewBadge({ state }: { state?: ReviewState }) {
  if (!state) return <span className="text-xs text-muted-foreground">…</span>
  if (state.missing_signoff?.length && state.approvals) return <span className="text-xs text-blue-700 dark:text-blue-400">needs owner/admin sign-off</span>
  if (state.changes_requested) return <span className="text-xs text-amber-700 dark:text-amber-400">changes requested</span>
  if (state.approvals) return <span className="text-xs text-green-700 dark:text-green-400">{state.approvals} approval{state.approvals > 1 ? 's' : ''}</span>
  return <span className="text-xs text-muted-foreground">awaiting review</span>
}
