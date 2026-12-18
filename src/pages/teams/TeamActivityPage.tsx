import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ActivityFeed, ErrorText } from "@/components/teams/team-ui"
import {
  activityCategory, downloadFile, listTeamActivity, listTeamMembers, teamErrorMessage, toCsv,
  type ActivityCategory, type TeamActivity, type TeamMember,
} from "@/lib/teams"
import { cn } from "@/lib/utils"
import { useTeam } from "@/pages/teams/team-context"

const FILTERS: { key: ActivityCategory | "all"; label: string }[] = [
  { key: "all", label: "All" }, { key: "data", label: "Data" }, { key: "submission", label: "Reviews" },
  { key: "member", label: "Members" }, { key: "invitation", label: "Invitations" }, { key: "team", label: "Team" },
]

export function TeamActivityPage() {
  const { team } = useTeam()
  const [params, setParams] = useSearchParams()
  const person = params.get("person") ?? "all"
  const [items, setItems] = useState<TeamActivity[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [filter, setFilter] = useState<ActivityCategory | "all">("all")
  const [limit, setLimit] = useState(200)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([listTeamActivity(team.id, limit), listTeamMembers(team.id)])
      .then(([a, m]) => { setItems(a); setMembers(m) }).catch(e => setError(teamErrorMessage(e)))
  }, [team.id, limit])
  const people = useMemo(() => {
    const map = new Map<string, string>()
    for (const a of items) if (a.actor_id) map.set(a.actor_id, a.actor_email ?? a.actor_id)
    for (const m of members) map.set(m.user_id, m.email ?? m.user_id)
    return [...map].sort((a, b) => a[1].localeCompare(b[1]))
  }, [items, members])
  const shown = useMemo(() => items.filter(a => (filter === "all" || activityCategory(a.action) === filter) && (person === "all" || a.actor_id === person)),
    [items, filter, person])

  function exportCsv() {
    const csv = toCsv([["time", "person", "category", "action", "what happened"],
      ...shown.map(a => [new Date(a.created_at).toISOString(), a.actor_email, activityCategory(a.action), a.action, a.summary])])
    downloadFile(`${team.name.replace(/\W+/g, "-").toLowerCase()}-activity.csv`, csv, "text/csv")
  }

  return <Card>
    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
      <div>
        <CardTitle>Activity Log</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          Recorded automatically: who added or changed data, reviewed submissions, managed invitations or members, and when.
          Only team members can see it, and entries can't be edited.
        </p>
      </div>
      <Button variant="outline" onClick={exportCsv} disabled={!shown.length}><Download /> Export CSV</Button>
    </CardHeader>
    <CardContent className="flex flex-col gap-3">
      <ErrorText error={error} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm" role="tablist" aria-label="Activity type">
          {FILTERS.map(f => <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}
            className={cn("rounded-md px-2.5 py-1 text-muted-foreground hover:text-foreground", filter === f.key && "bg-background text-foreground shadow-sm")}>{f.label}</button>)}
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">Person
          <select className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={person}
            onChange={e => setParams(p => { if (e.target.value === "all") p.delete("person"); else p.set("person", e.target.value); return p }, { replace: true })}>
            <option value="all">Everyone</option>
            {people.map(([id, email]) => <option key={id} value={id}>{email}</option>)}
          </select>
        </label>
      </div>
      <ActivityFeed items={shown} empty="Nothing recorded for these filters yet." />
      {items.length >= limit && <button type="button" className="self-center text-sm underline" onClick={() => setLimit(l => l + 200)}>Load more</button>}
    </CardContent>
  </Card>
}
