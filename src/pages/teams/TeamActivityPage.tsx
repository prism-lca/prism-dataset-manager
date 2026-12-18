import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ActivityFeed, ErrorText } from "@/components/teams/team-ui"
import { activityCategory, listTeamActivity, teamErrorMessage, type ActivityCategory, type TeamActivity } from "@/lib/teams"
import { cn } from "@/lib/utils"
import { useTeam } from "@/pages/teams/team-context"

const FILTERS: { key: ActivityCategory | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "data", label: "Data" },
  { key: "submission", label: "Reviews" },
  { key: "member", label: "Members" },
  { key: "invitation", label: "Invitations" },
  { key: "team", label: "Team" },
]

export function TeamActivityPage() {
  const { team } = useTeam()
  const [items, setItems] = useState<TeamActivity[]>([])
  const [filter, setFilter] = useState<ActivityCategory | "all">("all")
  const [limit, setLimit] = useState(100)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listTeamActivity(team.id, limit).then(setItems).catch(e => setError(teamErrorMessage(e)))
  }, [team.id, limit])
  const shown = useMemo(() => filter === "all" ? items : items.filter(a => activityCategory(a.action) === filter), [items, filter])

  return <Card>
    <CardHeader>
      <CardTitle>Activity Log</CardTitle>
      <p className="text-sm text-muted-foreground">
        Recorded automatically: who added or changed data, reviewed submissions, managed invitations, or changed members, and when.
        Only team members can see it, and entries can't be edited.
      </p>
    </CardHeader>
    <CardContent className="flex flex-col gap-3">
      <ErrorText error={error} />
      <div className="flex flex-wrap gap-1 self-start rounded-lg bg-muted p-1 text-sm">
        {FILTERS.map(f => <button key={f.key} type="button" onClick={() => setFilter(f.key)}
          className={cn("rounded-md px-2.5 py-1 text-muted-foreground hover:text-foreground", filter === f.key && "bg-background text-foreground shadow-sm")}>
          {f.label}
        </button>)}
      </div>
      <ActivityFeed items={shown} empty="Nothing recorded for this filter yet." />
      {items.length >= limit && <button type="button" className="self-center text-sm underline" onClick={() => setLimit(l => l + 100)}>Load more</button>}
    </CardContent>
  </Card>
}
