import { useCallback, useEffect, useState, type FormEvent } from "react"
import { Link, Navigate, useNavigate } from "react-router-dom"
import { Link2, Plus, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ErrorText, RoleBadge } from "@/components/teams/team-ui"
import {
  createTeam, inviteCodeFrom, listMemberCounts, listMyInvitations, respondToInvitation, teamErrorMessage, formatWhen,
  type Team, type TeamInvitation,
} from "@/lib/teams"
import { supabase } from "@/lib/supabase"
import { useSessionStore } from "@/state/session"
import { useTeamsStore } from "@/state/teams"

type Invite = TeamInvitation & { team: Pick<Team, "name" | "description"> | null }

export function MyTeams() {
  const session = useSessionStore(s => s.session)
  const initialized = useSessionStore(s => s.initialized)
  const { teams, roles, loaded, reload } = useTeamsStore()
  const [invites, setInvites] = useState<Invite[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [creating, setCreating] = useState(false)
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const email = session?.user.email

  const load = useCallback(async () => {
    if (!email) return
    try {
      const [inv, c] = await Promise.all([listMyInvitations(email), listMemberCounts()])
      setInvites(inv); setCounts(c)
    } catch (e) { setError(teamErrorMessage(e)) }
  }, [email])
  useEffect(() => { void load() }, [load, teams])

  if (!supabase) return <p className="text-sm text-muted-foreground">Supabase is not configured, so teams are unavailable.</p>
  if (initialized && !session) return <Navigate to="/sign-in?next=/teams" replace />

  async function respond(inv: Invite, accept: boolean) {
    setError(null)
    try { await respondToInvitation(inv.id, accept); await reload(); await load() }
    catch (e) { setError(teamErrorMessage(e)) }
  }

  return <div className="mx-auto flex max-w-4xl flex-col gap-4">
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="text-xl">My Teams</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">Teams you belong to and your role in each.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setJoining(true)}><Link2 /> Join with link</Button>
          <Button onClick={() => setCreating(true)}><Plus /> Create team</Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ErrorText error={error} />
        {invites.length > 0 && <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Invitations</h3>
          {invites.map(inv => <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50/60 p-3 dark:bg-amber-950/20">
            <div>
              <div className="font-medium">{inv.team?.name ?? "A team"}</div>
              <div className="text-xs text-muted-foreground">
                You were invited as {inv.role === "admin" ? "an Admin" : "a Member"} · {formatWhen(inv.created_at)}
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => respond(inv, true)}>Accept</Button>
              <Button size="sm" variant="outline" onClick={() => respond(inv, false)}>Decline</Button>
            </div>
          </div>)}
        </section>}

        {!loaded ? <p className="text-sm text-muted-foreground">Loading…</p>
          : teams.length === 0 ? <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center">
            <Users className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">You're not in a team yet. Create one, join with an invite link, or ask a team Owner or Admin to invite your email.</p>
          </div>
          : <div className="grid gap-3 sm:grid-cols-2">
            {teams.map(t => <Link key={t.id} to={`/teams/${t.id}`}
              className="flex flex-col gap-1 rounded-lg border p-4 transition-colors hover:border-foreground/40 hover:bg-muted/40">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{t.name}</span>
                {roles[t.id] && <RoleBadge role={roles[t.id]} />}
              </div>
              {t.description && <p className="line-clamp-2 text-sm text-muted-foreground">{t.description}</p>}
              <p className="text-xs text-muted-foreground">{counts[t.id] ?? 1} member{(counts[t.id] ?? 1) === 1 ? "" : "s"}</p>
            </Link>)}
          </div>}
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          Joining is by invitation: an Owner or Admin invites your email, and the invitation shows up here for you to accept or decline.
        </p>
      </CardContent>
    </Card>
    <CreateTeamDialog open={creating} onOpenChange={setCreating} onCreated={reload} />
    <JoinLinkDialog open={joining} onOpenChange={setJoining} />
  </div>
}

function CreateTeamDialog({ open, onOpenChange, onCreated }: {
  open: boolean; onOpenChange: (o: boolean) => void; onCreated: () => Promise<void>
}) {
  const navigate = useNavigate()
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const team = await createTeam(name, description)
      await onCreated()
      onOpenChange(false); setName(""); setDescription("")
      navigate(`/teams/${team.id}/members`)
    } catch (err) { setError(teamErrorMessage(err)) } finally { setBusy(false) }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Create team</DialogTitle>
          <DialogDescription>You'll be the team's Owner. Next you can invite your teammates.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="team-name">Team name</Label>
          <Input id="team-name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Sustainable Apparel Lab" maxLength={200} required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="team-desc">Description</Label>
          <Textarea id="team-desc" value={description} onChange={e => setDescription(e.target.value)} placeholder="What is this team working on?" maxLength={2000} rows={3} />
        </div>
        <ErrorText error={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={busy || !name.trim()}>{busy ? "Creating…" : "Create team"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}

function JoinLinkDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate()
  const [value, setValue] = useState("")
  useEffect(() => { if (open) setValue("") }, [open])
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); const code = inviteCodeFrom(value); if (code) { onOpenChange(false); navigate(`/join/${code}`) } }}>
        <DialogHeader>
          <DialogTitle>Join with an invite link</DialogTitle>
          <DialogDescription>Paste the link or code a teammate shared with you. You'll see the team before joining.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="join-link">Invite link or code</Label>
          <Input id="join-link" value={value} onChange={e => setValue(e.target.value)} placeholder="https://…/join/ABC123" autoFocus />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={!inviteCodeFrom(value)}>Continue</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
