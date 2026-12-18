import { useCallback, useEffect, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Link2, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useConfirm } from "@/components/teams/confirm-dialog"
import { ErrorText, Notice, RoleBadge } from "@/components/teams/team-ui"
import { OpenWorkWarning } from "@/components/teams/open-work-warning"
import { EditProfileDialog } from "@/components/teams/edit-profile-dialog"
import {
  ROLE_LABELS, can, cancelInvitation, formatWhen, inviteToTeam, listPendingInvitations, listTeamActivity, listTeamApprovals,
  fullName, listProfiles, listTeamDatasets, listTeamMembers, listTeamSubmissions, memberStats, removeTeamMember, resendInvitation, setMemberRole, teamErrorMessage,
  type Profile, type SubmissionApproval, type TeamActivity, type TeamDataset, type TeamInvitation, type TeamMember, type TeamRole, type TeamSubmission,
} from "@/lib/teams"
import { useTeam } from "@/pages/teams/team-context"

const selectClass = "h-8 rounded-md border bg-background px-2 text-sm"

export function TeamMembers() {
  const { team, role, userId, refresh } = useTeam()
  const navigate = useNavigate()
  const [members, setMembers] = useState<TeamMember[]>([])
  const [invites, setInvites] = useState<TeamInvitation[]>([])
  const [ctx, setCtx] = useState<{ data: TeamDataset[]; subs: TeamSubmission[]; approvals: SubmissionApproval[]; activity: TeamActivity[] }>({ data: [], subs: [], approvals: [], activity: [] })
  const [inviting, setInviting] = useState(false)
  const [profiles, setProfiles] = useState<Record<string, Profile>>({})
  const [editingProfile, setEditingProfile] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { ask, dialog } = useConfirm()

  const load = useCallback(async () => {
    try {
      const [m, i, data, subs, approvals, activity] = await Promise.all([listTeamMembers(team.id), listPendingInvitations(team.id),
        listTeamDatasets(team.id), listTeamSubmissions(team.id), listTeamApprovals(team.id), listTeamActivity(team.id, 1000)])
      setMembers(m); setInvites(i); setCtx({ data, subs, approvals, activity })
      setProfiles(await listProfiles(m.map(x => x.user_id)))
    } catch (e) { setError(teamErrorMessage(e)) }
  }, [team.id])
  useEffect(() => { void load() }, [load])

  async function act(action: () => Promise<unknown>, done?: string) {
    setError(null); setNotice(null)
    try { await action(); await load(); if (done) setNotice(done) } catch (e) { setError(teamErrorMessage(e)) }
  }
  const label = (m: TeamMember) => fullName(profiles[m.user_id]) || m.email || "a member"
  const openWork = (id: string) => ({
    subs: ctx.subs.filter(s => s.submitted_by === id && s.status === "pending"),
    claims: ctx.data.filter(d => d.claimed_by === id),
  })

  return <Card>
    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
      <div>
        <CardTitle>Members</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">{members.length} member{members.length === 1 ? "" : "s"}{invites.length ? ` · ${invites.length} invited` : ""}</p>
      </div>
      {can.invite(role)
        ? <div className="flex gap-2">
          <Button asChild variant="outline"><Link to="../settings#invite-link"><Link2 /> Invite link</Link></Button>
          <Button onClick={() => setInviting(true)}><UserPlus /> Invite by email</Button>
        </div>
        : <span className="text-xs text-muted-foreground">Only Owners and Admins can invite people.</span>}
    </CardHeader>
    <CardContent className="flex flex-col gap-3">
      <ErrorText error={error} />
      <Notice text={notice} />
      {members.length > 0 && !fullName(profiles[userId]) && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm dark:bg-sky-950/30">
        <span>Add your name so teammates know who you are.</span>
        <Button size="sm" variant="outline" onClick={() => setEditingProfile(true)}>Add your name</Button>
      </div>}
      <Table>
        <TableHeader><TableRow>
          <TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead>
          <TableHead className="text-center" title="Datasets in Team Data they contributed">Shared</TableHead>
          <TableHead className="text-center" title="Submissions they approved or rejected">Reviewed</TableHead>
          <TableHead className="text-center" title="Their submissions that were rejected">Rejected</TableHead>
          <TableHead>Last active</TableHead><TableHead className="text-right">Actions</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {members.map(m => {
            const me = m.user_id === userId, s = memberStats(m.user_id, ctx.data, ctx.subs, ctx.approvals, ctx.activity)
            return <TableRow key={m.user_id}>
              <TableCell>
                <div className="font-medium">{fullName(profiles[m.user_id]) || <span className="font-normal text-muted-foreground italic">No name yet</span>}{me && <span className="font-normal text-muted-foreground"> (you)</span>}</div>
                <div className="text-xs text-muted-foreground">Joined {formatWhen(m.joined_at)}</div>
              </TableCell>
              <TableCell className="text-muted-foreground">{m.email ?? "—"}</TableCell>
              <TableCell>
                {can.changeRoles(role) && m.role !== "owner"
                  ? <select aria-label={`Role for ${label(m)}`} className={selectClass} value={m.role}
                    onChange={e => act(() => setMemberRole(team.id, m.user_id, e.target.value as "admin" | "member"), `${label(m)} is now ${ROLE_LABELS[e.target.value as TeamRole]}.`)}>
                    <option value="admin">Admin</option><option value="member">Member</option>
                  </select>
                  : <RoleBadge role={m.role} />}
              </TableCell>
              <TableCell className="text-center tabular-nums">{s.shared}</TableCell>
              <TableCell className="text-center tabular-nums">{s.reviewed}</TableCell>
              <TableCell className={`text-center tabular-nums ${s.rejected ? "text-destructive" : "text-muted-foreground"}`}>{s.rejected}</TableCell>
              <TableCell className="text-muted-foreground">{s.lastActive ? formatWhen(s.lastActive) : "—"}</TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-1">
                  {me && <Button size="xs" variant="ghost" onClick={() => setEditingProfile(true)}>Edit profile</Button>}
                  <Button asChild size="xs" variant="ghost"><Link to={`../activity?person=${m.user_id}`}>Activity</Link></Button>
                  {!me && can.removeMember(role, m.role) && <Button size="xs" variant="ghost" className="text-destructive" onClick={() => ask({
                    title: `Remove ${label(m)}?`, destructive: true, confirmLabel: "Remove",
                    description: `They'll lose access to ${team.name} and be notified. Data they shared stays in the team.`,
                    body: <OpenWorkWarning {...openWork(m.user_id)} you={false} />,
                    onConfirm: async () => { await removeTeamMember(team.id, m.user_id); await load(); setNotice(`${label(m)} was removed.`) },
                  })}>Remove</Button>}
                  {me && m.role !== "owner" && <Button size="xs" variant="ghost" className="text-destructive" onClick={() => ask({
                    title: `Leave ${team.name}?`, destructive: true, confirmLabel: "Leave team",
                    description: "You'll need a new invitation to rejoin. Data you shared stays in the team.",
                    body: <OpenWorkWarning {...openWork(userId)} you />,
                    onConfirm: async () => { await removeTeamMember(team.id, userId); await refresh(); navigate("/teams") },
                  })}>Leave</Button>}
                </div>
              </TableCell>
            </TableRow>
          })}
          {invites.map(i => <TableRow key={i.id}>
            <TableCell className="text-muted-foreground italic">Not joined yet<div className="text-xs not-italic">Sent {formatWhen(i.created_at)}</div></TableCell>
            <TableCell className="text-muted-foreground">{i.email}</TableCell>
            <TableCell><span className="flex items-center gap-1.5"><RoleBadge role="invited" /><span className="text-xs text-muted-foreground">as {ROLE_LABELS[i.role]}</span></span></TableCell>
            <TableCell colSpan={4} className="text-xs text-muted-foreground">Waiting for them to accept</TableCell>
            <TableCell className="text-right">
              {can.invite(role) && <div className="flex justify-end gap-1">
                <Button size="xs" variant="ghost" onClick={() => act(() => resendInvitation(i.id), `Invitation resent to ${i.email}.`)}>Resend</Button>
                <Button size="xs" variant="ghost" className="text-destructive" onClick={() => act(() => cancelInvitation(i.id), `Invitation for ${i.email} cancelled.`)}>Cancel</Button>
              </div>}
            </TableCell>
          </TableRow>)}
        </TableBody>
      </Table>
      <p className="text-xs text-muted-foreground">
        Shared, Reviewed and Rejected are counted from this team's history and can be used to credit contributors.{" "}
        {can.changeRoles(role) ? <>To make someone Owner, use <Link className="underline" to="../settings">Settings → Transfer ownership</Link>.</>
          : <>See <Link className="underline" to="../settings">Roles</Link> for what each role can do.</>}
      </p>
    </CardContent>
    <EditProfileDialog open={editingProfile} onOpenChange={setEditingProfile} profile={profiles[userId]}
      onSaved={async msg => { await load(); setNotice(msg) }} />
    <InviteDialog open={inviting} onOpenChange={setInviting} onDone={async msg => { await load(); setNotice(msg) }} />
    {dialog}
  </Card>
}

function InviteDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: (msg: string) => Promise<void> }) {
  const { team, role } = useTeam()
  const [emails, setEmails] = useState("")
  const [inviteRole, setInviteRole] = useState<"admin" | "member">("member")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (open) { setEmails(""); setInviteRole("member"); setError(null) } }, [open])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const list = [...new Set(emails.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))]
    const bad = list.filter(x => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))
    if (!list.length) return setError("Enter at least one email address.")
    if (bad.length) return setError(`Not a valid email: ${bad.join(", ")}`)
    setBusy(true); setError(null)
    const failed: string[] = []
    for (const addr of list) {
      try { await inviteToTeam(team.id, addr, inviteRole) } catch (err) { failed.push(`${addr}: ${teamErrorMessage(err)}`) }
    }
    setBusy(false)
    const sent = list.length - failed.length
    if (failed.length && !sent) return setError(failed.join("\n"))
    onOpenChange(false)
    await onDone(`${sent} invitation${sent === 1 ? "" : "s"} sent.${failed.length ? ` Skipped ${failed.length}: ${failed.join("; ")}` : ""} They'll see it on My Teams.`)
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Invite by email</DialogTitle>
          <DialogDescription>They'll get a notification and see the invitation on My Teams after signing in with this email, where they can accept or decline it.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="invite-emails">Email addresses</Label>
          <Textarea id="invite-emails" rows={2} value={emails} onChange={e => setEmails(e.target.value)} placeholder="name@fitnyc.edu, another@fitnyc.edu" autoFocus />
          <p className="text-xs text-muted-foreground">Separate several emails with commas or new lines.</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="invite-role">Role</Label>
          <select id="invite-role" className={`${selectClass} h-9`} value={inviteRole} onChange={e => setInviteRole(e.target.value as "admin" | "member")}>
            <option value="member">Member: view, copy and submit data</option>
            {can.inviteAdmins(role) && <option value="admin">Admin: also invite, remove Members and review</option>}
          </select>
        </div>
        <ErrorText error={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={busy || !emails.trim()}>{busy ? "Sending…" : "Send invites"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
