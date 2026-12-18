import { useEffect, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ActivityFeed, ErrorText } from "@/components/teams/team-ui"
import {
  can, deleteTeam, listPendingInvitations, listTeamActivity, listTeamDatasets, listTeamMembers, listTeamSubmissions,
  teamErrorMessage, updateTeam, type TeamActivity,
} from "@/lib/teams"
import { useTeam } from "@/pages/teams/team-context"

interface Stats { members: number; processes: number; flows: number; other: number; pendingReviews: number; pendingInvites: number }

export function TeamOverview() {
  const { team, role, refresh } = useTeam()
  const navigate = useNavigate()
  const [stats, setStats] = useState<Stats>()
  const [activity, setActivity] = useState<TeamActivity[]>([])
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      listTeamMembers(team.id), listTeamDatasets(team.id), listTeamSubmissions(team.id, "pending"),
      listPendingInvitations(team.id), listTeamActivity(team.id, 6),
    ]).then(([m, d, s, i, a]) => {
      setStats({
        members: m.length,
        processes: d.filter(x => x.type === "process").length,
        flows: d.filter(x => x.type === "flow").length,
        other: d.filter(x => x.type !== "process" && x.type !== "flow").length,
        pendingReviews: s.length, pendingInvites: i.length,
      })
      setActivity(a)
    }).catch(e => setError(teamErrorMessage(e)))
  }, [team.id, team.updated_at])

  async function handleDelete() {
    if (!window.confirm(`Delete "${team.name}"? Its members, shared data and activity log will be removed. Members' own datasets are not affected.`)) return
    try { await deleteTeam(team.id); await refresh(); navigate("/teams") } catch (e) { setError(teamErrorMessage(e)) }
  }

  const tiles: { label: string; value?: number; to: string }[] = [
    { label: "Members", value: stats?.members, to: "members" },
    { label: "Processes", value: stats?.processes, to: "data?type=process" },
    { label: "Flows", value: stats?.flows, to: "data?type=flow" },
    { label: "Pending reviews", value: stats?.pendingReviews, to: "data#pending" },
  ]

  return <>
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>About this team</CardTitle>
          <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{team.description || "No description yet."}</p>
          <p className="mt-2 text-xs text-muted-foreground">Created {new Date(team.created_at).toLocaleDateString()}</p>
        </div>
        {can.editTeam(role) && <Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil /> Edit team</Button>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ErrorText error={error} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {tiles.map(t => <Link key={t.label} to={t.to} className="rounded-lg border p-3 transition-colors hover:bg-muted/50">
            <div className="text-2xl font-semibold">{t.value ?? "–"}</div>
            <div className="text-xs text-muted-foreground">{t.label}</div>
          </Link>)}
        </div>
        {stats && (stats.other > 0 || stats.pendingInvites > 0) && <p className="text-xs text-muted-foreground">
          {stats.other > 0 && `${stats.other} other shared dataset${stats.other === 1 ? "" : "s"} (units, sources, contacts…). `}
          {stats.pendingInvites > 0 && `${stats.pendingInvites} pending invitation${stats.pendingInvites === 1 ? "" : "s"}.`}
        </p>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">Recent activity</CardTitle>
        <Link to="activity" className="text-xs text-muted-foreground underline-offset-2 hover:underline">View all</Link>
      </CardHeader>
      <CardContent><ActivityFeed items={activity} /></CardContent>
    </Card>
    {can.deleteTeam(role) && <Card className="border-destructive/30">
      <CardHeader><CardTitle className="text-base">Danger zone</CardTitle></CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Deleting the team removes its members, shared data and activity log.</p>
        <Button variant="destructive" size="sm" onClick={handleDelete}>Delete team</Button>
      </CardContent>
    </Card>}
    <EditTeamDialog open={editing} onOpenChange={setEditing} />
  </>
}

function EditTeamDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { team, refresh } = useTeam()
  const [name, setName] = useState(team.name)
  const [description, setDescription] = useState(team.description)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (open) { setName(team.name); setDescription(team.description); setError(null) } }, [open, team])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await updateTeam(team.id, name, description); await refresh(); onOpenChange(false) }
    catch (err) { setError(teamErrorMessage(err)) } finally { setBusy(false) }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Edit team</DialogTitle>
          <DialogDescription>Changes are recorded in the activity log.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="edit-name">Team name</Label>
          <Input id="edit-name" value={name} onChange={e => setName(e.target.value)} maxLength={200} required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="edit-desc">Description</Label>
          <Textarea id="edit-desc" value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} rows={4} />
        </div>
        <ErrorText error={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
