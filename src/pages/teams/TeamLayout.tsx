import { useCallback, useEffect, useState } from "react"
import { Link, NavLink, Navigate, Outlet, useParams } from "react-router-dom"
import { ArrowLeft } from "lucide-react"
import { RoleBadge } from "@/components/teams/team-ui"
import { can, getTeam, listTeamSubmissions, teamErrorMessage, type Team } from "@/lib/teams"
import { cn } from "@/lib/utils"
import type { TeamContext } from "@/pages/teams/team-context"
import { useSessionStore } from "@/state/session"
import { useTeamsStore } from "@/state/teams"

export function TeamLayout() {
  const { teamId } = useParams<{ teamId: string }>()
  const session = useSessionStore(s => s.session)
  const initialized = useSessionStore(s => s.initialized)
  const { roles, loaded, reload } = useTeamsStore()
  const [team, setTeam] = useState<Team | null>()
  const [reviewCount, setReviewCount] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const userId = session?.user.id

  const load = useCallback(async () => {
    if (!teamId) return
    try {
      const [t, pending] = await Promise.all([getTeam(teamId), listTeamSubmissions(teamId, "pending")])
      setTeam(t ?? null)
      setReviewCount(pending.filter(s => s.submitted_by !== userId).length)
    } catch (e) { setError(teamErrorMessage(e)) }
  }, [teamId, userId])
  useEffect(() => { void load() }, [load])

  if (initialized && !session) return <Navigate to={`/sign-in?next=/teams/${teamId}`} replace />
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>
  if (team === undefined || !loaded || !session) return <p className="text-sm text-muted-foreground">Loading…</p>
  const role = roles[team?.id ?? ""]
  if (!team || !role) return <div className="mx-auto max-w-4xl text-sm">
    <p className="mb-2">You're not a member of this team, or it no longer exists.</p>
    <Link className="underline" to="/teams">Back to My Teams</Link>
  </div>

  const reviewBadge = can.review(role, team) ? reviewCount : 0
  const tabs = [
    { to: "", label: "Overview", end: true },
    { to: "data", label: "Team Data" },
    { to: "reviews", label: "Reviews", badge: reviewBadge },
    { to: "members", label: "Members" },
    { to: "activity", label: "Activity" },
    { to: "settings", label: role === "owner" ? "Settings" : "Roles & Settings" },
  ]
  const ctx: TeamContext = {
    team, role, userId: session.user.id, email: session.user.email ?? "", reviewCount,
    refresh: async () => { await Promise.all([load(), reload()]) },
  }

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
    <nav className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm" aria-label="Team sections">
      {tabs.map(t => <NavLink key={t.label} to={t.to} end={t.end}
        className={({ isActive }) => cn("rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground",
          isActive && "bg-background text-foreground shadow-sm")}>
        {t.label}
        {!!t.badge && <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 text-[11px] font-semibold text-white" aria-label={`${t.badge} waiting`}>{t.badge}</span>}
      </NavLink>)}
    </nav>
    <Outlet context={ctx} />
  </div>
}
