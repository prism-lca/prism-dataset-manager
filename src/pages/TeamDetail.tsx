import { useCallback, useEffect, useState, type FormEvent } from "react"
import { Link, Navigate, useParams } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ChangeRequestCard } from "@/components/teams/change-request-card"
import { getDatasetTypeInfo, type DatasetSummary } from "@/lib/datasets"
import {
  addTeamMember,
  getTeam,
  listChangeRequests,
  listMyPrivateDatasets,
  listTeamDatasets,
  listTeamMembers,
  proposeAddToBaseline,
  removeTeamMember,
  type ChangeRequest,
  type Team,
  type TeamDatasetSummary,
  type TeamMember,
} from "@/lib/teams"
import { useSessionStore } from "@/state/session"

interface TeamState {
  team: Team
  members: TeamMember[]
  baseline: TeamDatasetSummary[]
  requests: ChangeRequest[]
  mine: DatasetSummary[]
}

export function TeamDetail() {
  const { id } = useParams<{ id: string }>()
  const session = useSessionStore((s) => s.session)
  const initialized = useSessionStore((s) => s.initialized)
  const userId = session?.user.id
  const [state, setState] = useState<TeamState | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)

  const load = useCallback(async () => {
    if (!id || !userId) return
    try {
      const team = await getTeam(id)
      if (!team) { setState(null); return }
      const [members, baseline, requests, mine] = await Promise.all([
        listTeamMembers(id), listTeamDatasets(id), listChangeRequests({ teamId: id }),
        listMyPrivateDatasets(userId),
      ])
      setState({ team, members, baseline, requests, mine })
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the team.")
    }
  }, [id, userId])

  useEffect(() => { load() }, [load])

  if (initialized && !session) return <Navigate to="/sign-in" replace />
  if (error && !state) return <p className="text-destructive" role="alert">{error}</p>
  if (state === undefined) return <p className="text-muted-foreground">Loading...</p>
  if (state === null) return <p className="text-muted-foreground">Team not found, or you aren't a member.</p>

  const { team, members, baseline, requests, mine } = state
  const isOwner = team.owner_id === userId
  const emailOf = (uid: string | null) => members.find((m) => m.user_id === uid)?.email ?? "former member"
  const nameOf = (datasetId: string) =>
    baseline.find((d) => d.id === datasetId)?.name ?? mine.find((d) => d.id === datasetId)?.name ?? datasetId
  const pending = requests.filter((r) => r.status === "pending")
  const reviewed = requests.filter((r) => r.status !== "pending")

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link to="/teams" className="text-muted-foreground text-sm hover:underline">← Back to teams</Link>
      <Card>
        <CardHeader>
          <CardTitle>{team.name}</CardTitle>
          {team.description && <p className="text-muted-foreground text-sm">{team.description}</p>}
          <p className="text-muted-foreground text-xs">
            {isOwner ? "You own this team and approve every change to its baseline." :
              `Changes you propose are applied after ${emailOf(team.owner_id)} (owner) approves them.`}
          </p>
        </CardHeader>
      </Card>

      {error && <p className="text-destructive text-sm" role="alert">{error}</p>}

      <Card>
        <CardHeader><CardTitle>Pending changes ({pending.length})</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3">
          {pending.length === 0 && <p className="text-muted-foreground text-sm">Nothing is waiting for review.</p>}
          {pending.map((r) => (
            <ChangeRequestCard key={r.id} request={r} datasetName={nameOf(r.dataset_id)}
              submitterEmail={emailOf(r.submitted_by)} reviewerEmail={emailOf(r.reviewed_by)}
              canReview={isOwner} canWithdraw={r.submitted_by === userId} onChanged={load} />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Shared baseline ({baseline.length})</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Version</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {baseline.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <Link to={`/open-data/${d.type}/${d.id}`} className="text-primary hover:underline">{d.name}</Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{getDatasetTypeInfo(d.type)?.singular}</TableCell>
                    <TableCell className="text-muted-foreground">v{d.team_version}</TableCell>
                  </TableRow>
                ))}
                {baseline.length === 0 && (
                  <TableRow><TableCell colSpan={3} className="text-muted-foreground">
                    The baseline is empty. Propose one of your datasets below.
                  </TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <ProposeAddForm teamId={team.id} mine={mine}
            pendingIds={new Set(pending.filter((r) => r.kind === "add").map((r) => r.dataset_id))}
            onDone={load} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Members ({members.length})</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ul className="flex flex-col divide-y">
            {members.map((m) => (
              <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-sm">
                  {m.email} <span className="text-muted-foreground text-xs">{m.role === "owner" ? "Owner" : "Member"}</span>
                </span>
                {m.role !== "owner" && (isOwner || m.user_id === userId) && (
                  <Button size="sm" variant="outline" onClick={async () => {
                    setError(null)
                    try { await removeTeamMember(team.id, m.user_id); await load() }
                    catch (e) { setError(e instanceof Error ? e.message : "Couldn't remove member.") }
                  }}>
                    {m.user_id === userId ? "Leave team" : "Remove"}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {isOwner && <AddMemberForm teamId={team.id} onDone={load} />}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Review history ({reviewed.length})</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Button size="sm" variant="outline" className="self-start" onClick={() => setShowHistory(!showHistory)}>
            {showHistory ? "Hide" : "Show"} reviewed requests
          </Button>
          {showHistory && reviewed.map((r) => (
            <ChangeRequestCard key={r.id} request={r} datasetName={nameOf(r.dataset_id)}
              submitterEmail={emailOf(r.submitted_by)} reviewerEmail={emailOf(r.reviewed_by)}
              canReview={false} canWithdraw={false} onChanged={load} />
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function AddMemberForm({ teamId, onDone }: { teamId: string; onDone: () => Promise<void> }) {
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try { await addTeamMember(teamId, email); setEmail(""); await onDone() }
    catch (err) { setError(err instanceof Error ? err.message : "Couldn't add member.") }
    finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <Label htmlFor="member-email">Add a member by email</Label>
      <div className="flex flex-wrap gap-2">
        <Input id="member-email" type="email" required className="max-w-sm" value={email}
          onChange={(e) => setEmail(e.target.value)} placeholder="colleague@example.com" />
        <Button type="submit" disabled={busy}>{busy ? "Adding..." : "Add"}</Button>
      </div>
      <p className="text-muted-foreground text-xs">They need to have signed in to PRISM once.</p>
      {error && <p className="text-destructive text-sm" role="alert">{error}</p>}
    </form>
  )
}

function ProposeAddForm({ teamId, mine, pendingIds, onDone }: {
  teamId: string; mine: DatasetSummary[]; pendingIds: Set<string>; onDone: () => Promise<void>
}) {
  const options = mine.filter((d) => !pendingIds.has(d.id))
  const [datasetId, setDatasetId] = useState("")
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try { await proposeAddToBaseline(teamId, datasetId, message); setDatasetId(""); setMessage(""); await onDone() }
    catch (err) { setError(err instanceof Error ? err.message : "Couldn't submit the proposal.") }
    finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-lg border p-4">
      <Label htmlFor="propose-dataset">Propose one of your private datasets for the baseline</Label>
      <select id="propose-dataset" required value={datasetId} onChange={(e) => setDatasetId(e.target.value)}
        className="border-input bg-background h-9 rounded-md border px-3 text-sm">
        <option value="">{options.length ? "Choose a dataset..." : "You have no private datasets to propose"}</option>
        {options.map((d) => (
          <option key={d.id} value={d.id}>{getDatasetTypeInfo(d.type)?.singular}: {d.name}</option>
        ))}
      </select>
      <Input aria-label="Message to the owner" placeholder="Message to the owner (optional)" maxLength={2000}
        value={message} onChange={(e) => setMessage(e.target.value)} />
      <p className="text-muted-foreground text-xs">
        Once approved, the dataset belongs to the team baseline and can only change through approved proposals.
        Anything it references must be public or already in this baseline.
      </p>
      {error && <p className="text-destructive text-sm" role="alert">{error}</p>}
      <Button type="submit" disabled={busy || !datasetId} className="self-start">
        {busy ? "Submitting..." : "Submit for approval"}
      </Button>
    </form>
  )
}
