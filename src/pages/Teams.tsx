import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TestFeatureNote } from "@/components/team/submission-status"
import { createTeam, joinTeam, listMyTeams, listTeamMembers, type Team, type TeamMember } from "@/lib/teams"
import { TeamGuide } from "@/components/team/team-guide"
import { useSessionStore } from "@/state/session"

export function Teams() {
  const userId = useSessionStore((s) => s.session?.user.id)
  const [teams, setTeams] = useState<Team[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    listMyTeams()
      .then((rows) => { if (!cancelled) setTeams(rows) })
      .catch((err) => { if (!cancelled) setLoadError(err instanceof Error ? err.message : "Couldn't load your teams.") })
    return () => { cancelled = true }
  }, [userId])

  if (!userId) {
    return (
      <p className="text-muted-foreground">
        <Link to="/sign-in" className="text-primary hover:underline">Sign in</Link> to create or join a team.
      </p>
    )
  }

  function added(team: Team) {
    setTeams((prev) => [...(prev ?? []).filter((t) => t.id !== team.id), team]
      .sort((a, b) => a.name.localeCompare(b.name)))
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <TestFeatureNote />
      <TeamGuide />
      <div className="grid gap-4 md:grid-cols-2">
        <TeamAction
          title="Create a team"
          hint="You'll get a join code to share with teammates."
          label="Team name"
          placeholder="For example: Steel LCA group"
          button="Create team"
          action={createTeam}
          onDone={added}
        />
        <TeamAction
          title="Join a team"
          hint="Ask a teammate for their team's join code."
          label="Join code"
          placeholder="8 characters, for example 3F9A1C0B"
          button="Join team"
          action={joinTeam}
          onDone={added}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>My teams</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {loadError && <p className="text-sm text-destructive" role="alert">{loadError}</p>}
          {teams?.length === 0 && <p className="text-sm text-muted-foreground">You aren't in any team yet.</p>}
          {teams?.map((team) => <TeamCard key={team.id} team={team} />)}
        </CardContent>
      </Card>
    </div>
  )
}

function TeamAction(props: {
  title: string
  hint: string
  label: string
  placeholder: string
  button: string
  action: (value: string) => Promise<Team>
  onDone: (team: Team) => void
}) {
  const [value, setValue] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputId = `team-action-${props.button.replace(/\s/g, "-").toLowerCase()}`

  async function run(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      props.onDone(await props.action(value))
      setValue("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{props.title}</CardTitle>
        <p className="text-sm text-muted-foreground">{props.hint}</p>
      </CardHeader>
      <CardContent>
        <form onSubmit={run} className="flex flex-col gap-2">
          <Label htmlFor={inputId}>{props.label}</Label>
          <Input id={inputId} value={value} placeholder={props.placeholder} onChange={(e) => setValue(e.target.value)} />
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" size="sm" className="self-start" disabled={busy || !value.trim()}>
            {busy ? "Working..." : props.button}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

function TeamCard({ team }: { team: Team }) {
  const [members, setMembers] = useState<TeamMember[]>([])
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    listTeamMembers(team.id).then((rows) => { if (!cancelled) setMembers(rows) }).catch(() => {})
    return () => { cancelled = true }
  }, [team.id])

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{team.name}</h3>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Join code</span>
          <code className="rounded bg-muted px-2 py-0.5">{team.join_code}</code>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Copy join code for ${team.name}`}
            onClick={() => navigator.clipboard?.writeText(team.join_code).then(() => setCopied(true))}
          >
            <Copy className="size-4" />
          </Button>
          {copied && <span className="text-xs text-muted-foreground">Copied</span>}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {members.length} {members.length === 1 ? "member" : "members"}:{" "}
        {members.map((m) => `${m.display_name || "(no email)"}${m.role === "owner" ? " (owner)" : ""}`).join(", ")}
      </p>
      <Link to={`/team/submissions?team=${team.id}&who=everyone`} className="text-sm text-primary hover:underline">
        See this team's submissions
      </Link>
    </div>
  )
}
