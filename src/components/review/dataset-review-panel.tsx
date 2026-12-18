/**
 * Review panel under every dataset page: data checks (missing or inaccessible
 * data), open submissions touching the dataset, its version timeline with
 * restore, and team actions.
 */
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { GitPullRequest, History, ShieldCheck, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getDataset, getDatasetDependencies, type Dataset } from '@/lib/datasets'
import { completenessIssues, findUnreachableReferences, type DataIssue } from '@/lib/dataset-checks'
import { CHANGE_KIND_LABELS, listVersions, restoreVersion, versionContent, type DatasetVersion } from '@/lib/versions'
import { listOpenSubmissionsForDataset, proposeChange, submissionErrorMessage, type ChangeAction, type Submission } from '@/lib/submissions'
import { listKnownMembers, moveDatasetsToTeam, type TeamMember } from '@/lib/teams'
import { releasesContainingDataset } from '@/lib/releases'
import { useSessionStore } from '@/state/session'
import { teamName, useTeamsStore } from '@/state/teams'
import { FieldDiff } from './field-diff'
import { IssueList } from './issue-list'
import { selectClass } from '@/lib/utils'

export function DatasetReviewPanel() {
  const { id } = useParams<{ id: string }>()
  const userId = useSessionStore(s => s.session?.user.id)
  return id ? <ReviewPanel key={`${id}:${userId}`} id={id} userId={userId} /> : null
}

function ReviewPanel({ id, userId }: { id: string; userId?: string }) {
  const navigate = useNavigate()
  const teams = useTeamsStore(s => s.teams)
  const reloadTeams = useTeamsStore(s => s.reload)
  const roles = useTeamsStore(s => s.roles)
  const [dataset, setDataset] = useState<Dataset | null>()
  const [versions, setVersions] = useState<DatasetVersion[] | null>(null)
  const [issues, setIssues] = useState<DataIssue[] | null>(null)
  const [openSubs, setOpenSubs] = useState<(Submission & { action: ChangeAction })[]>([])
  const [members, setMembers] = useState<Map<string, TeamMember>>(new Map())
  const [releasedIn, setReleasedIn] = useState<Map<string, { id: string; tag: string }[]>>(new Map())
  const [moveTeam, setMoveTeam] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const d = await getDataset(id)
    setDataset(d ?? null)
    if (!d) return
    const [unreachable, history] = await Promise.all([
      findUnreachableReferences(d.payload).catch(() => [] as DataIssue[]),
      listVersions(id).catch(() => null),
    ])
    setIssues([...unreachable, ...completenessIssues(d.type, d.payload)])
    setVersions(history)
    if (history === null) setLoadError('Version history is unavailable. Apply the team review migration to enable it.')
    if (userId) {
      listKnownMembers().then(setMembers).catch(() => {})
      if (d.team_id) listOpenSubmissionsForDataset(id).then(setOpenSubs).catch(() => {})
      if (d.team_id) releasesContainingDataset(id).then(setReleasedIn).catch(() => {})
    }
  }, [id, userId])

  useEffect(() => { load().catch(e => setLoadError(submissionErrorMessage(e))) }, [load])

  if (dataset === undefined) return null
  if (dataset === null) return loadError ? <p role="alert">{loadError}</p> : null

  const isOwner = !!userId && dataset.created_by === userId
  const isPersonal = !dataset.team_id && dataset.visibility === 'private'
  const inTeam = !!dataset.team_id && teams.some(t => t.id === dataset.team_id)
  const canEditDirectly = isOwner && isPersonal
  // Restoring a team dataset: its owner, or any admin of its team.
  const canRestoreTeam = inTeam && (isOwner || roles[dataset.team_id!] === 'admin')
  const versionNo = new Map(versions?.map(v => [v.id, v.version_no]))
  const latest = versions?.[0]
  const previousVersion = versions?.[1]

  function who(user: string | null) {
    if (!user) return 'the system'
    if (user === userId) return 'you'
    return members.get(user)?.email ?? 'another user'
  }

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(null)
    try { await action() } catch (e) { setError(submissionErrorMessage(e)) } finally { setBusy(false) }
  }

  const restore = (v: DatasetVersion, prompt = `Restore version ${v.version_no}? Its content becomes a new version; nothing in the history is lost.`) => run(async () => {
    if (!window.confirm(prompt)) return
    await restoreVersion(v.id, dataset.updated_at)
    window.location.reload()
  })

  const proposeRestore = (v: DatasetVersion, title = `Restore ${dataset.name} to version ${v.version_no}`) => run(async () => {
    const sid = await proposeChange({
      teamId: dataset.team_id!, datasetId: dataset.id, type: dataset.type, action: 'update',
      baseVersionId: latest?.id, newTitle: title,
      name: v.name, description: v.description, payload: v.payload,
    })
    navigate(`/submissions/${sid}`)
  })

  const proposeDelete = () => run(async () => {
    if (!window.confirm(`Propose deleting "${dataset.name}"? Teammates review it before anything is removed.`)) return
    const sid = await proposeChange({
      teamId: dataset.team_id!, datasetId: dataset.id, type: dataset.type, action: 'delete',
      baseVersionId: latest?.id, newTitle: `Delete ${dataset.name}`,
    })
    navigate(`/submissions/${sid}`)
  })

  const move = () => run(async () => {
    if (!moveTeam) return
    const deps = await getDatasetDependencies(dataset.id)
    const privateDeps = deps.filter(d => d.created_by === userId && d.visibility === 'private' && !d.team_id)
    const team = teamName(teams, moveTeam)
    const extra = privateDeps.length ? ` It references ${privateDeps.length} of your private dataset(s), which move with it.` : ''
    if (!window.confirm(`Move "${dataset.name}" into team ${team}?${extra} After moving, changes go through team review and cannot be made directly.`)) return
    await moveDatasetsToTeam([dataset.id, ...privateDeps.map(d => d.id)], moveTeam)
    await reloadTeams()
    window.location.reload()
  })

  return <div className="mx-auto mt-6 flex max-w-4xl flex-col gap-4">
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5" />Data checks</CardTitle>
        <span className="text-xs text-muted-foreground">
          {dataset.visibility === 'public' ? 'Open Data' : dataset.team_id ? `Team: ${teamName(teams, dataset.team_id) ?? 'unknown'}` : 'My Data'}
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {issues ? <IssueList issues={issues} okText="Nothing missing: every linked dataset is reachable and key fields are filled in." /> : <p className="text-sm text-muted-foreground">Checking…</p>}
        <div className="flex flex-wrap gap-2">
          {canEditDirectly && <Button asChild size="sm" variant="outline"><Link to={`/open-data/${dataset.type}/${dataset.id}/edit`}>Edit</Link></Button>}
          {inTeam && <Button asChild size="sm" variant="outline"><Link to={`/open-data/${dataset.type}/${dataset.id}/edit`}>Propose a change</Link></Button>}
          {inTeam && <Button size="sm" variant="outline" disabled={busy} onClick={proposeDelete}>Propose deletion</Button>}
          {canEditDirectly && teams.length > 0 && <div className="flex items-center gap-2">
            <select aria-label="Team to move into" className={`${selectClass} w-auto`} value={moveTeam} onChange={e => setMoveTeam(e.target.value)}>
              <option value="">Move into a team…</option>
              {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <Button size="sm" variant="outline" disabled={busy || !moveTeam} onClick={move}>Move</Button>
          </div>}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>

    {openSubs.length > 0 && <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><GitPullRequest className="size-5" />Draft and open submissions changing this dataset</CardTitle></CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-1 text-sm">
          {openSubs.map(s => <li key={s.id}>
            <Link className="text-primary hover:underline" to={`/submissions/${s.id}`}>{s.title}</Link>
            <span className="text-muted-foreground"> · proposes {s.action === 'delete' ? 'deleting it' : 'an update'} · {s.status} · by {who(s.created_by)}</span>
          </li>)}
        </ul>
      </CardContent>
    </Card>}

    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2"><History className="size-5" />Version history</CardTitle>
        {previousVersion && (canEditDirectly || canRestoreTeam) && <Button size="sm" variant="outline" disabled={busy}
          title={`Go back to v${previousVersion.version_no}. The undo is saved as a new version.`}
          onClick={() => canEditDirectly
            ? restore(previousVersion, `Undo the last change? "${dataset.name}" goes back to v${previousVersion.version_no}; the undo is saved as a new version, so you can redo it from the history.`)
            : proposeRestore(previousVersion, `Undo last change to ${dataset.name}`)}>
          <Undo2 className="size-4" />{canEditDirectly ? 'Undo last change' : 'Propose undoing last change'}
        </Button>}
      </CardHeader>
      <CardContent>
        {latest?.submission_id && canRestoreTeam && <p className="mb-3 text-sm text-muted-foreground">
          The last change came from a <Link className="text-primary hover:underline" to={`/submissions/${latest.submission_id}`}>merged submission</Link>.
          To undo everything it changed, across all its datasets, open it and choose Revert.
        </p>}
        {loadError && <p className="text-sm text-muted-foreground">{loadError}</p>}
        {inTeam && !canRestoreTeam && <p className="mb-3 text-xs text-muted-foreground">Only this dataset's owner or a team admin can restore earlier versions.</p>}
        {versions && versions.length === 0 && <p className="text-sm text-muted-foreground">No versions recorded yet.</p>}
        {versions && <ol className="relative flex flex-col gap-3 border-l pl-5">
          {versions.map((v, i) => {
            const previous = versions[i + 1]
            const isLatest = i === 0
            return <li key={v.id} className="relative">
              <span className={`absolute -left-[1.6rem] top-1.5 size-2.5 rounded-full ${isLatest ? 'bg-primary' : 'bg-muted-foreground/40'}`} />
              <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <strong>v{v.version_no}</strong>
                <span>{CHANGE_KIND_LABELS[v.change_kind]}</span>
                {v.restored_from && versionNo.has(v.restored_from) && <span className="text-muted-foreground">(from v{versionNo.get(v.restored_from)})</span>}
                {v.submission_id && <Link className="text-primary hover:underline" to={`/submissions/${v.submission_id}`}>view submission</Link>}
                <span className="text-muted-foreground">· {new Date(v.created_at).toLocaleString()} · by {who(v.changed_by)}</span>
                {isLatest && <span className="rounded bg-muted px-1.5 text-xs">current</span>}
                {releasedIn.get(v.id)?.map(r => <Link key={r.id} to={`/releases/${r.id}`} className="rounded bg-purple-100 px-1.5 text-xs text-purple-800 dark:bg-purple-950 dark:text-purple-300">release {r.tag}</Link>)}
              </div>
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-muted-foreground">
                  {previous ? `Changes from v${previous.version_no}` : 'First recorded version'}
                </summary>
                <div className="mt-2 flex flex-col gap-2">
                  {previous ? <FieldDiff before={versionContent(previous)} after={versionContent(v)} /> : <p className="text-xs text-muted-foreground">Nothing earlier to compare with.</p>}
                  {!isLatest && <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground">What restoring v{v.version_no} would change</summary>
                    <div className="mt-2"><FieldDiff before={versionContent(dataset)} after={versionContent(v)} emptyText="Identical to the current version." /></div>
                  </details>}
                  {!isLatest && canEditDirectly && <Button size="sm" variant="outline" className="self-start" disabled={busy} onClick={() => restore(v)}>Restore this version</Button>}
                  {!isLatest && canRestoreTeam && <Button size="sm" variant="outline" className="self-start" disabled={busy} onClick={() => proposeRestore(v)}>Propose restoring this version</Button>}
                </div>
              </details>
            </li>
          })}
        </ol>}
      </CardContent>
    </Card>
  </div>
}
