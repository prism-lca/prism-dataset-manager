import { useCallback, useEffect, useState } from "react"
import { NavLink, Navigate, Outlet, useParams } from "react-router-dom"
import { ArrowLeft } from "lucide-react"
import { Link } from "react-router-dom"
import { RoleBadge } from "@/components/teams/team-ui"
import { getTeam, teamErrorMessage, type Team } from "@/lib/teams"
import type { TeamContext } from "@/pages/teams/team-context"
import { cn } from "@/lib/utils"
import { useSessionStore } from "@/state/session"
import { useTeamsStore } from "@/state/teams"

const TABS = [
  { to: "", label: "Overview", end: true },
  { to: "members", label: "Members" },
  { to: "data", label: "Team Data" },
  { to: "activity", label: "Activity" },
]

export function TeamLayout() {
  const { teamId } = useParams<{ teamId: string }>()
  const session = useSessionStore(s => s.session)
  const initialized = useSessionStore(s => s.initialized)
  const { roles, loaded, reload } = useTeamsStore()
  const [team, setTeam] = useState<Team | null>()
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!teamId) return
    try { setTeam((await getTeam(teamId)) ?? null) } catch (e) { setError(teamErrorMessage(e)) }
  }, [teamId])
  useEffect(() => { void load() }, [load])

  if (initialized && !session) return <Navigate to={`/sign-in?next=/teams/${teamId}`} replace />
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>
  if (team === undefined || !loaded || !session) return <p className="text-sm text-muted-foreground">Loading…</p>
  const role = roles[team?.id ?? ""]
  if (!team || !role) return <div className="mx-auto max-w-4xl text-sm">
    <p className="mb-2">You're not a member of this team, or it no longer exists.</p>
    <Link className="underline" to="/teams">Back to My Teams</Link>
  </div>

  const refresh = async () => { await Promise.all([load(), reload()]) }
  const ctx: TeamContext = { team, role, userId: session.user.id, email: session.user.email ?? "", refresh }

  return <div className="mx-auto flex max-w-5xl flex-col gap-4">
    <div>
      <Link to="/teams" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3" /> My Teams
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{team.name}</h1>
        <RoleBadge role={role} />
      </div>
    </div>
    <nav className="flex gap-1 rounded-lg bg-muted p-1 text-sm" aria-label="Team sections">
      {TABS.map(t => <NavLink key={t.label} to={t.to} end={t.end}
        className={({ isActive }) => cn("rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground",
          isActive && "bg-background text-foreground shadow-sm")}>
        {t.label}
      </NavLink>)}
    </nav>
    <Outlet context={ctx} />
  </div>
}
