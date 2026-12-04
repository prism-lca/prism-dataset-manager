import { useCallback, useEffect, useState } from "react"
import { Link, useParams } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { JsonDataViewer } from "@/components/ilcd/json-data-viewer"
import { ChangeRequestCard } from "@/components/teams/change-request-card"
import { getDataset, type Dataset } from "@/lib/datasets"
import {
  getTeam,
  listChangeRequests,
  listDatasetVersions,
  listTeamMembers,
  restoreVersion,
  type ChangeRequest,
  type DatasetVersion,
  type Team,
  type TeamMember,
} from "@/lib/teams"
import { useSessionStore } from "@/state/session"

interface PanelState {
  dataset: Dataset
  team: Team
  members: TeamMember[]
  versions: DatasetVersion[]
  pending: ChangeRequest[]
}

/** Baseline status, pending proposals and version history for a team dataset. */
export function DatasetTeamPanel() {
  const { id } = useParams<{ id: string }>()
  const userId = useSessionStore((s) => s.session?.user.id)
  const [state, setState] = useState<PanelState | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setState(null)
    if (!id || !userId) return
    try {
      const dataset = await getDataset(id)
      if (!dataset || dataset.visibility !== "team" || !dataset.team_id) return
      const [team, members, versions, pending] = await Promise.all([
        getTeam(dataset.team_id), listTeamMembers(dataset.team_id),
        listDatasetVersions(id), listChangeRequests({ datasetId: id, status: "pending" }),
      ])
      if (team) setState({ dataset, team, members, versions, pending })
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load version history.")
    }
  }, [id, userId])

  useEffect(() => { load() }, [load])

  if (error) return <p className="text-destructive mx-auto mt-6 max-w-4xl text-sm" role="alert">{error}</p>
  if (!state) return null
  const { dataset, team, members, versions, pending } = state
  const isOwner = team.owner_id === userId
  const emailOf = (uid: string | null) => members.find((m) => m.user_id === uid)?.email ?? "former member"

  return (
    <section className="mx-auto mt-6 flex max-w-4xl flex-col gap-4 rounded-lg border p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-medium">Team baseline · v{dataset.team_version}</h2>
          <p className="text-muted-foreground text-sm">
            Shared in <Link to={`/teams/${team.id}`} className="text-primary hover:underline">{team.name}</Link>.
            Edits are submitted as proposals and applied after the owner approves them.
          </p>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link to={`/open-data/${dataset.type}/${dataset.id}/edit`}>Propose an edit</Link>
        </Button>
      </div>

      {pending.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Pending proposals ({pending.length})</h3>
          {pending.map((r) => (
            <ChangeRequestCard key={r.id} request={r} datasetName={dataset.name}
              submitterEmail={emailOf(r.submitted_by)} reviewerEmail={emailOf(r.reviewed_by)}
              canReview={isOwner} canWithdraw={r.submitted_by === userId}
              onChanged={load} />
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Version history ({versions.length})</h3>
        {versions.map((v) => (
          <VersionRow key={v.id} version={v} current={v.version === dataset.team_version}
            canRestore={isOwner} emailOf={emailOf} onRestored={() => { load() }} />
        ))}
      </div>
    </section>
  )
}

function VersionRow({ version: v, current, canRestore, emailOf, onRestored }: {
  version: DatasetVersion
  current: boolean
  canRestore: boolean
  emailOf: (uid: string | null) => string
  onRestored: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function restore() {
    setBusy(true)
    setError(null)
    try { await restoreVersion(v.dataset_id, v.version, note); onRestored() }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't restore."); setBusy(false) }
  }

  const origin = v.restored_from_version
    ? `Restored from v${v.restored_from_version} by ${emailOf(v.approved_by)}`
    : `Proposed by ${emailOf(v.submitted_by)}, approved by ${emailOf(v.approved_by)}`

  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">v{v.version}{current && " (current)"} · {v.name}</p>
        <span className="text-muted-foreground text-xs">{new Date(v.created_at).toLocaleString()}</span>
      </div>
      <p className="text-muted-foreground text-xs">{origin}</p>
      {v.note && <p className="text-sm">{v.note}</p>}
      <details>
        <summary className="cursor-pointer text-sm">View this version</summary>
        <div className="mt-2"><JsonDataViewer value={v.payload} /></div>
      </details>
      {canRestore && !current && (
        confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label="Restore note" placeholder="Why restore? (optional)" className="max-w-xs"
              value={note} onChange={(e) => setNote(e.target.value)} />
            <Button size="sm" disabled={busy} onClick={restore}>{busy ? "Restoring..." : `Restore as new version`}</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" className="self-start" onClick={() => setConfirming(true)}>
            Restore v{v.version}
          </Button>
        )
      )}
      {error && <p className="text-destructive text-sm" role="alert">{error}</p>}
    </div>
  )
}

/** Shown above dataset forms when saving will create a proposal, not an edit. */
export function TeamProposalNotice() {
  const { id } = useParams<{ id: string }>()
  const [dataset, setDataset] = useState<Dataset | null>(null)
  useEffect(() => {
    if (!id) return
    getDataset(id).then((d) => setDataset(d ?? null)).catch(() => setDataset(null))
  }, [id])
  if (!id || dataset?.id !== id || dataset.visibility !== "team") return null
  return (
    <p className="bg-muted mx-auto mb-4 max-w-4xl rounded-md p-3 text-sm" role="status">
      This dataset is in a team baseline (currently v{dataset.team_version}). Saving submits your changes as a
      proposal; the baseline only changes when the team owner approves it.
    </p>
  )
}
