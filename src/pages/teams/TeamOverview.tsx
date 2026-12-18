import { useEffect, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { EditTeamDialog } from "@/components/teams/edit-team-dialog"
import { ActivityFeed, ErrorText, SectionTitle, Tags } from "@/components/teams/team-ui"
import {
  can, listPendingInvitations, listTeamActivity, listTeamApprovals, listTeamDatasets, listTeamMembers, listTeamSubmissions,
  memberStats, shortName, teamErrorMessage,
  type SubmissionApproval, type TeamActivity, type TeamDataset, type TeamInvitation, type TeamMember, type TeamSubmission,
} from "@/lib/teams"
import { useTeam } from "@/pages/teams/team-context"

interface Loaded {
  members: TeamMember[]; data: TeamDataset[]; subs: TeamSubmission[]; approvals: SubmissionApproval[]
  invites: TeamInvitation[]; activity: TeamActivity[]
}

export function TeamOverview() {
  const { team, role, userId } = useTeam()
  const [d, setD] = useState<Loaded>()
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([listTeamMembers(team.id), listTeamDatasets(team.id), listTeamSubmissions(team.id), listTeamApprovals(team.id),
      listPendingInvitations(team.id), listTeamActivity(team.id, 200)])
      .then(([members, data, subs, approvals, invites, activity]) => setD({ members, data, subs, approvals, invites, activity }))
      .catch(e => setError(teamErrorMessage(e)))
  }, [team.id, team.updated_at])

  if (error) return <ErrorText error={error} />
  if (!d) return <p className="text-sm text-muted-foreground">Loading…</p>

  const pending = d.subs.filter(s => s.status === "pending")
  const approvedBy = (id: string) => d.approvals.filter(a => a.submission_id === id).map(a => a.user_id)
  const toReview = can.review(role, team) ? pending.filter(s => s.submitted_by !== userId && !approvedBy(s.id).includes(userId)) : []
  const mine = pending.filter(s => s.submitted_by === userId)
  const claims = d.data.filter(x => x.claimed_by === userId)
  const owner = d.members.find(m => m.role === "owner")
  const tags = [...new Set(d.data.flatMap(x => x.tags))].sort()
  const top = d.members.map(m => ({ m, s: memberStats(m.user_id, d.data, d.subs, d.approvals, d.activity) }))
    .sort((a, b) => b.s.shared - a.s.shared || b.s.reviewed - a.s.reviewed).slice(0, 3)

  const attention: { icon: string; text: ReactNode; to: string; cta: string }[] = []
  if (toReview.length) attention.push({ icon: "📝", text: <><b>{toReview.length}</b> submission{toReview.length === 1 ? "" : "s"} waiting for your review</>, to: "reviews", cta: "Review now" })
  if (mine.length) attention.push({ icon: "⏳", text: <>Your submission{mine.length === 1 ? "" : "s"} {mine.map(s => s.name).join(", ")} {mine.length === 1 ? "is" : "are"} waiting for review</>, to: "reviews", cta: "View" })
  if (claims.length) attention.push({ icon: "✏️", text: <>You're editing {claims.map(c => c.name).join(", ")}. Release when you're done.</>, to: "data", cta: "Open" })
  if (can.invite(role) && d.invites.length) attention.push({ icon: "✉️", text: <>{d.invites.length} invitation{d.invites.length === 1 ? "" : "s"} not answered yet</>, to: "members", cta: "Members" })

  const tiles = [
    { label: "Members", value: d.members.length, to: "members" },
    { label: "Processes", value: d.data.filter(x => x.type === "process").length, to: "data?type=process" },
    { label: "Flows", value: d.data.filter(x => x.type === "flow").length, to: "data?type=flow" },
    { label: "Pending reviews", value: pending.length, to: "reviews" },
  ]

  return <>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {tiles.map(t => <Link key={t.label} to={t.to} className="rounded-xl border p-4 transition-colors hover:bg-muted/50">
        <div className="text-2xl font-semibold tabular-nums">{t.value}</div>
        <div className="text-xs text-muted-foreground">{t.label}</div>
      </Link>)}
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className="flex flex-col gap-4">
        <Card><CardContent>
          <SectionTitle>Needs your attention</SectionTitle>
          {attention.length === 0
            ? <p className="text-sm text-muted-foreground">✅ Nothing needs your attention right now.</p>
            : <ul className="flex flex-col gap-2">{attention.map((a, i) => <li key={i} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted" aria-hidden>{a.icon}</span>
              <span className="flex-1">{a.text}</span>
              <Button asChild size="sm" variant="outline"><Link to={a.to}>{a.cta}</Link></Button>
            </li>)}</ul>}
        </CardContent></Card>
        <Card><CardContent>
          <SectionTitle action={<Link to="activity" className="text-xs text-muted-foreground hover:underline">View all →</Link>}>Recent activity</SectionTitle>
          <ActivityFeed items={d.activity.slice(0, 6)} />
        </CardContent></Card>
      </div>
      <div className="flex flex-col gap-4">
        <Card><CardContent>
          <SectionTitle action={can.editTeam(role) && <Button size="xs" variant="ghost" onClick={() => setEditing(true)}><Pencil /> Edit</Button>}>About</SectionTitle>
          <p className="mb-3 text-sm whitespace-pre-wrap">{team.description || <span className="text-muted-foreground">No description yet.</span>}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Created</dt><dd>{new Date(team.created_at).toLocaleDateString()}</dd>
            <dt className="text-muted-foreground">Owner</dt><dd>{owner?.email ?? "—"}</dd>
            <dt className="text-muted-foreground">Review rule</dt>
            <dd>{team.approvals_required} approval{team.approvals_required === 1 ? "" : "s"}, {team.members_can_review ? "anyone but the author reviews" : "Owner/Admins review"}</dd>
            <dt className="text-muted-foreground">Tags</dt><dd>{tags.length ? <Tags tags={tags} /> : "—"}</dd>
          </dl>
        </CardContent></Card>
        <Card><CardContent>
          <SectionTitle action={<Link to="members" className="text-xs text-muted-foreground hover:underline">All →</Link>}>Top contributors</SectionTitle>
          <ul className="flex flex-col text-sm">{top.map(({ m, s }) => <li key={m.user_id} className="flex justify-between border-b py-2 last:border-b-0">
            <span>{m.user_id === userId ? "You" : shortName(m.email)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{s.shared} shared · {s.reviewed} reviewed</span>
          </li>)}</ul>
        </CardContent></Card>
      </div>
    </div>
    <EditTeamDialog open={editing} onOpenChange={setEditing} />
  </>
}
