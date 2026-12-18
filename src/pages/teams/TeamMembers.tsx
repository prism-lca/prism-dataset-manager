import { useCallback, useEffect, useState, type FormEvent } from "react"
import { useNavigate } from "react-router-dom"
import { Check, Minus, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ErrorText, RoleBadge } from "@/components/teams/team-ui"
import {
  PERMISSIONS, ROLE_LABELS, can, cancelInvitation, formatWhen, inviteToTeam, listPendingInvitations, listTeamMembers,
  removeTeamMember, setMemberRole, teamErrorMessage, transferOwnership, type TeamInvitation, type TeamMember, type TeamRole,
} from "@/lib/teams"
import { useTeam } from "@/pages/teams/team-context"

const selectClass = "h-8 rounded-md border bg-background px-2 text-sm"

export function TeamMembers() {
  const { team, role, userId, refresh } = useTeam()
  const navigate = useNavigate()
  const [members, setMembers] = useState<TeamMember[]>([])
  const [invites, setInvites] = useState<TeamInvitation[]>([])
  const [inviting, setInviting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [m, i] = await Promise.all([listTeamMembers(team.id), listPendingInvitations(team.id)])
      setMembers(m); setInvites(i)
    } catch (e) { setError(teamErrorMessage(e)) }
  }, [team.id])
  useEffect(() => { void load() }, [load])

  async function act(action: () => Promise<unknown>, done?: string) {
    setError(null); setNotice(null)
    try { await action(); await load(); if (done) setNotice(done) } catch (e) { setError(teamErrorMessage(e)) }
  }

  const label = (m: TeamMember) => m.email ?? "a member"

  return <>
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>Members</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{members.length} member{members.length === 1 ? "" : "s"}{invites.length ? ` · ${invites.length} invited` : ""}</p>
        </div>
        {can.invite(role)
          ? <Button onClick={() => setInviting(true)}><UserPlus /> Invite by email</Button>
          : <span className="text-xs text-muted-foreground">Only Owners and Admins can invite people.</span>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ErrorText error={error} />
        {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>}
        <Table>
          <TableHeader><TableRow>
            <TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>Joined</TableHead><TableHead className="text-right">Actions</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {members.map(m => {
              const me = m.user_id === userId
              return <TableRow key={m.user_id}>
                <TableCell>{label(m)}{me && <span className="text-muted-foreground"> (you)</span>}</TableCell>
                <TableCell>
                  {can.changeRoles(role) && m.role !== "owner"
                    ? <select aria-label={`Role for ${label(m)}`} className={selectClass} value={m.role}
                        onChange={e => act(() => setMemberRole(team.id, m.user_id, e.target.value as "admin" | "member"),
                          `${label(m)} is now ${ROLE_LABELS[e.target.value as TeamRole]}.`)}>
                        <option value="admin">Admin</option><option value="member">Member</option>
                      </select>
                    : <RoleBadge role={m.role} />}
                </TableCell>
                <TableCell className="text-muted-foreground">{formatWhen(m.joined_at)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    {can.changeRoles(role) && m.role !== "owner" && <Button size="xs" variant="ghost" onClick={() => {
                      if (window.confirm(`Make ${label(m)} the Owner? You will become an Admin.`)) {
                        void act(async () => { await transferOwnership(team.id, m.user_id); await refresh() }, `${label(m)} is now the Owner.`)
                      }
                    }}>Make owner</Button>}
                    {!me && can.removeMember(role, m.role) && <Button size="xs" variant="ghost" className="text-destructive" onClick={() => {
                      if (window.confirm(`Remove ${label(m)} from ${team.name}? Data they shared stays in the team.`)) {
                        void act(() => removeTeamMember(team.id, m.user_id), `${label(m)} was removed.`)
                      }
                    }}>Remove</Button>}
                    {me && m.role !== "owner" && <Button size="xs" variant="ghost" className="text-destructive" onClick={() => {
                      if (window.confirm(`Leave ${team.name}?`)) {
                        void act(async () => { await removeTeamMember(team.id, userId); await refresh(); navigate("/teams") })
                      }
                    }}>Leave team</Button>}
                  </div>
                </TableCell>
              </TableRow>
            })}
            {invites.map(i => <TableRow key={i.id}>
              <TableCell className="text-muted-foreground">{i.email}</TableCell>
              <TableCell><span className="flex items-center gap-1.5"><RoleBadge role="invited" /><span className="text-xs text-muted-foreground">as {ROLE_LABELS[i.role]}</span></span></TableCell>
              <TableCell className="text-muted-foreground">Sent {formatWhen(i.created_at)}</TableCell>
              <TableCell className="text-right">
                {can.invite(role) && <Button size="xs" variant="ghost" className="text-destructive"
                  onClick={() => act(() => cancelInvitation(i.id), `Invitation for ${i.email} cancelled.`)}>Cancel invite</Button>}
              </TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle className="text-base">Who can do what</CardTitle></CardHeader>
      <CardContent>
        <Table>
          <TableHeader><TableRow>
            <TableHead>Action</TableHead>
            {(["owner", "admin", "member"] as TeamRole[]).map(r => <TableHead key={r} className={`text-center ${r === role ? "text-foreground" : ""}`}>
              {ROLE_LABELS[r]}{r === role && " (you)"}
            </TableHead>)}
          </TableRow></TableHeader>
          <TableBody>
            {PERMISSIONS.map(p => <TableRow key={p.action}>
              <TableCell>{p.action}</TableCell>
              {(["owner", "admin", "member"] as TeamRole[]).map(r => <TableCell key={r} className="text-center">
                {p.roles.includes(r)
                  ? <Check aria-label="allowed" className="mx-auto size-4 text-emerald-600" />
                  : <Minus aria-label="not allowed" className="mx-auto size-4 text-muted-foreground" />}
              </TableCell>)}
            </TableRow>)}
          </TableBody>
        </Table>
      </CardContent>
    </Card>

    <InviteDialog open={inviting} onOpenChange={setInviting}
      onInvited={async email => { await load(); setNotice(`Invitation sent to ${email}. They'll see it on their My Teams page.`) }} />
  </>
}

function InviteDialog({ open, onOpenChange, onInvited }: {
  open: boolean; onOpenChange: (o: boolean) => void; onInvited: (email: string) => Promise<void>
}) {
  const { team, role } = useTeam()
  const [email, setEmail] = useState("")
  const [inviteRole, setInviteRole] = useState<"admin" | "member">("member")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (open) { setEmail(""); setInviteRole("member"); setError(null) } }, [open])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await inviteToTeam(team.id, email, inviteRole); onOpenChange(false); await onInvited(email.trim().toLowerCase()) }
    catch (err) { setError(teamErrorMessage(err)) } finally { setBusy(false) }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Invite by email</DialogTitle>
          <DialogDescription>
            They'll see the invitation on their My Teams page after signing in with this email, and can accept or decline it.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="invite-email">Email</Label>
          <Input id="invite-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@fitnyc.edu" required autoFocus />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="invite-role">Role</Label>
          <select id="invite-role" className={`${selectClass} h-9`} value={inviteRole} onChange={e => setInviteRole(e.target.value as "admin" | "member")}>
            <option value="member">Member: view and submit data</option>
            {can.inviteAdmins(role) && <option value="admin">Admin: also invite, remove Members and review</option>}
          </select>
        </div>
        <ErrorText error={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={busy || !email.trim()}>{busy ? "Sending…" : "Send invite"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
