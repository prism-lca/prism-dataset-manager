import { useCallback, useEffect, useState, type ReactNode } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { Check, Copy, Minus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useConfirm } from "@/components/teams/confirm-dialog"
import { EditTeamDialog } from "@/components/teams/edit-team-dialog"
import { OpenWorkWarning } from "@/components/teams/open-work-warning"
import { EmptyState, ErrorText, Notice, RoleBadge } from "@/components/teams/team-ui"
import {
  ROLE_INFO, ROLE_LABELS, can, createInviteLink, deleteTeam, disableInviteLink, formatWhen, getInviteLink, inviteUrl,
  listTeamDatasets, listTeamMembers, listTeamSubmissions, permissionRows, removeTeamMember, setReviewRules, teamErrorMessage,
  transferOwnership, type InviteLink, type TeamDataset, type TeamMember, type TeamRole, type TeamSubmission,
} from "@/lib/teams"
import { useTeam } from "@/pages/teams/team-context"

const ROLES: TeamRole[] = ["owner", "admin", "member"]
const selectClass = "h-8 rounded-md border bg-background px-2 text-sm disabled:opacity-60"

function Setting({ title, help, children }: { title: string; help: ReactNode; children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-4 border-b py-4 last:border-b-0">
    <div className="min-w-60 flex-1"><div className="text-sm font-medium">{title}</div><p className="text-xs text-muted-foreground">{help}</p></div>
    {children}
  </div>
}

export function TeamSettings() {
  const { team, role, userId, refresh } = useTeam()
  const owner = role === "owner"
  const navigate = useNavigate()
  const { hash } = useLocation()
  const [members, setMembers] = useState<TeamMember[]>([])
  const [mine, setMine] = useState<{ subs: TeamSubmission[]; claims: TeamDataset[] }>({ subs: [], claims: [] })
  const [link, setLink] = useState<InviteLink>()
  const [linkRole, setLinkRole] = useState<"member" | "admin">("member")
  const [linkDays, setLinkDays] = useState(7)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { ask, dialog } = useConfirm()

  const load = useCallback(async () => {
    try {
      const [m, subs, data, l] = await Promise.all([listTeamMembers(team.id), listTeamSubmissions(team.id, "pending"), listTeamDatasets(team.id),
        can.manageLink(role) ? getInviteLink(team.id) : Promise.resolve(undefined)])
      setMembers(m); setLink(l)
      setMine({ subs: subs.filter(s => s.submitted_by === userId), claims: data.filter(d => d.claimed_by === userId) })
    } catch (e) { setError(teamErrorMessage(e)) }
  }, [team.id, role, userId])
  useEffect(() => { void load() }, [load])
  useEffect(() => { if (hash) setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth" }), 100) }, [hash])

  async function act(action: () => Promise<unknown>, done: string) {
    setError(null); setNotice(null)
    try { await action(); await Promise.all([load(), refresh()]); setNotice(done) } catch (e) { setError(teamErrorMessage(e)) }
  }
  const linkLive = link && link.active && new Date(link.expires_at) > new Date()
  const others = members.filter(m => m.user_id !== userId)

  return <>
    <ErrorText error={error} />
    <Notice text={notice} />

    {owner && <Card>
      <CardHeader><CardTitle>Team profile</CardTitle></CardHeader>
      <CardContent>
        <Setting title="Name and description" help={team.name}><Button size="sm" variant="outline" onClick={() => setEditing(true)}>Edit</Button></Setting>
      </CardContent>
    </Card>}

    <Card>
      <CardHeader>
        <CardTitle>Review rules</CardTitle>
        <p className="text-sm text-muted-foreground">How submissions are approved into Team Data.{!owner && " Only the Owner can change these."}</p>
      </CardHeader>
      <CardContent>
        <Setting title="Approvals required" help="How many reviewers must approve before a submission is added.">
          <select aria-label="Approvals required" className={selectClass} disabled={!owner} value={team.approvals_required}
            onChange={e => act(() => setReviewRules(team.id, +e.target.value, team.members_can_review), "Review rules updated.")}>
            {[1, 2, 3].map(n => <option key={n} value={n}>{n} approval{n === 1 ? "" : "s"}</option>)}
          </select>
        </Setting>
        <Setting title="Members can review" help="Let Members approve each other's submissions (never their own). Useful for peer review in class.">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" role="switch" className="size-4 accent-foreground" disabled={!owner} checked={team.members_can_review}
              onChange={e => act(() => setReviewRules(team.id, team.approvals_required, e.target.checked), "Review rules updated.")} />
            {team.members_can_review ? "On" : "Off"}
          </label>
        </Setting>
      </CardContent>
    </Card>

    {can.manageLink(role) && <Card id="invite-link">
      <CardHeader>
        <CardTitle>Invite link</CardTitle>
        <p className="text-sm text-muted-foreground">Anyone signed in with the link can join without an email invitation. Good for a whole class. Turn it off or make a new one if it's shared too widely.</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {linkLive && link ? <>
          <div className="flex items-center gap-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2 font-mono text-xs">
            <span className="flex-1 truncate">{inviteUrl(link.code)}</span>
            <Button size="xs" variant="outline" onClick={async () => { await navigator.clipboard?.writeText(inviteUrl(link.code)); setNotice("Link copied.") }}><Copy /> Copy</Button>
          </div>
          <p className="text-xs text-muted-foreground">Joins as {ROLE_LABELS[link.role]} · expires {formatWhen(link.expires_at)} ({new Date(link.expires_at).toLocaleDateString()})</p>
        </> : <EmptyState>{link ? "The invite link is off or has expired." : "No invite link yet."}</EmptyState>}
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col gap-1">People join as
            <select className={selectClass} value={linkRole} onChange={e => setLinkRole(e.target.value as "member" | "admin")}>
              <option value="member">Member</option>{can.inviteAdmins(role) && <option value="admin">Admin</option>}
            </select></label>
          <label className="flex flex-col gap-1">Expires after
            <select className={selectClass} value={linkDays} onChange={e => setLinkDays(+e.target.value)}>
              {[1, 7, 30].map(d => <option key={d} value={d}>{d} day{d === 1 ? "" : "s"}</option>)}
            </select></label>
          <Button size="sm" onClick={() => act(() => createInviteLink(team.id, linkRole, linkDays), linkLive ? "New link created. The old one no longer works." : "Invite link created.")}>
            {linkLive ? "Create new link" : "Create link"}</Button>
          {linkLive && <Button size="sm" variant="outline" className="text-destructive" onClick={() => act(() => disableInviteLink(team.id), "Invite link turned off.")}>Turn off link</Button>}
        </div>
      </CardContent>
    </Card>}

    <Card>
      <CardHeader>
        <CardTitle>Roles &amp; permissions</CardTitle>
        <p className="text-sm text-muted-foreground">Every member has one role. The database enforces these rules, so hidden buttons can't be bypassed.</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 md:grid-cols-3">
          {ROLES.map(r => <div key={r} className={`rounded-lg border p-4 ${r === role ? "border-foreground" : ""}`}>
            <div className="flex items-center justify-between"><RoleBadge role={r} />{r === role && <span className="text-xs text-muted-foreground">your role</span>}</div>
            <p className="mt-2 text-sm font-medium">{ROLE_INFO[r].title}</p>
            <p className="text-xs text-muted-foreground">{ROLE_INFO[r].text}</p>
            <p className="mt-2 text-xs">{members.filter(m => m.role === r).map(m => m.user_id === userId ? "You" : m.email).join(", ") || <span className="text-muted-foreground">Nobody yet</span>}</p>
          </div>)}
        </div>
        <details>
          <summary className="cursor-pointer text-sm font-medium">Who can do what</summary>
          <Table className="mt-2">
            <TableHeader><TableRow><TableHead>Action</TableHead>
              {ROLES.map(r => <TableHead key={r} className={`text-center ${r === role ? "text-foreground" : ""}`}>{ROLE_LABELS[r]}{r === role && " (you)"}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>{permissionRows(team).map(p => <TableRow key={p.action}><TableCell>{p.action}</TableCell>
              {ROLES.map(r => <TableCell key={r} className="text-center">{p.roles.includes(r)
                ? <Check aria-label="allowed" className="mx-auto size-4 text-emerald-600" />
                : <Minus aria-label="not allowed" className="mx-auto size-4 text-muted-foreground" />}</TableCell>)}
            </TableRow>)}</TableBody>
          </Table>
        </details>
      </CardContent>
    </Card>

    {owner ? <Card className="border-destructive/30">
      <CardHeader><CardTitle>Danger zone</CardTitle></CardHeader>
      <CardContent>
        <Setting title="Transfer ownership" help="Make another member the Owner. You'll become an Admin and can't undo this yourself.">
          <Button size="sm" variant="outline" disabled={!others.length} onClick={() => ask({
            title: "Transfer ownership", confirmLabel: "Transfer ownership",
            description: "The new Owner gets full control and is notified. You'll become an Admin.",
            body: <TransferPicker members={others} />,
            onConfirm: async () => {
              const id = (document.getElementById("new-owner") as HTMLSelectElement).value
              await transferOwnership(team.id, id); await Promise.all([load(), refresh()]); setNotice("Ownership transferred. You're now an Admin.")
            },
          })}>Transfer…</Button>
        </Setting>
        <Setting title="Delete team" help="Removes members, shared data and the activity log. Members are notified. Their own datasets are not affected.">
          <Button size="sm" variant="destructive" onClick={() => ask({
            title: `Delete ${team.name}?`, destructive: true, confirmLabel: "Delete team",
            description: "This can't be undone.",
            input: { label: `Type "${team.name}" to confirm`, mustEqual: team.name },
            onConfirm: async () => { await deleteTeam(team.id); await refresh(); navigate("/teams") },
          })}>Delete team</Button>
        </Setting>
      </CardContent>
    </Card> : <Card>
      <CardHeader><CardTitle>Leave team</CardTitle></CardHeader>
      <CardContent>
        <Setting title="Leave this team" help="You'll lose access to its data and need a new invitation to rejoin. Data you shared stays.">
          <Button size="sm" variant="destructive" onClick={() => ask({
            title: `Leave ${team.name}?`, destructive: true, confirmLabel: "Leave team",
            body: <OpenWorkWarning subs={mine.subs} claims={mine.claims} you />,
            onConfirm: async () => { await removeTeamMember(team.id, userId); await refresh(); navigate("/teams") },
          })}>Leave team</Button>
        </Setting>
      </CardContent>
    </Card>}

    {owner && <EditTeamDialog open={editing} onOpenChange={setEditing} />}
    {dialog}
  </>
}

function TransferPicker({ members }: { members: TeamMember[] }) {
  return <label className="flex flex-col gap-2 text-sm font-medium">New Owner
    <select id="new-owner" className="h-9 rounded-md border bg-background px-2 font-normal">
      {members.map(m => <option key={m.user_id} value={m.user_id}>{m.email} ({ROLE_LABELS[m.role]})</option>)}
    </select>
  </label>
}
