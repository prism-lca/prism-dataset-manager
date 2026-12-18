import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SubmissionStatusBadge, TestFeatureNote } from "@/components/team/submission-status"
import { getDatasetTypeInfo } from "@/lib/datasets"
import {
  listMyTeams,
  listSubmissions,
  listTeamMembers,
  SUBMISSION_STATUS,
  type SubmissionStatus,
  type SubmissionSummary,
  type Team,
  type TeamMember,
} from "@/lib/teams"
import { TeamGuide } from "@/components/team/team-guide"
import { useSessionStore } from "@/state/session"

const ALL = "all"

export function Submissions() {
  const userId = useSessionStore((s) => s.session?.user.id)
  const [params, setParams] = useSearchParams()
  const teamId = params.get("team") ?? ALL
  const who = params.get("who") ?? "me"
  const status = params.get("status") ?? ALL

  const [teams, setTeams] = useState<Team[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [rows, setRows] = useState<SubmissionSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) return
    Promise.all([listMyTeams(), listTeamMembers()])
      .then(([t, m]) => { setTeams(t); setMembers(m) })
      .catch(() => {})
  }, [userId])

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    setRows(null)
    setError(null)
    listSubmissions({
      teamId: teamId === ALL ? undefined : teamId,
      submittedBy: who === "me" ? userId : undefined,
      status: status === ALL ? undefined : status as SubmissionStatus,
    })
      .then((r) => { if (!cancelled) setRows(r) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load submissions.") })
    return () => { cancelled = true }
  }, [userId, teamId, who, status])

  if (!userId) {
    return (
      <p className="text-muted-foreground">
        <Link to="/sign-in" className="text-primary hover:underline">Sign in</Link> to see submissions.
      </p>
    )
  }

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next, { replace: true })
  }

  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? ""
  const memberName = (s: SubmissionSummary) => s.submitted_by === userId ? "You"
    : members.find((m) => m.team_id === s.team_id && m.user_id === s.submitted_by)?.display_name || "A teammate"

  return (
    <div className="flex flex-col gap-4">
      <TestFeatureNote />
      <TeamGuide />
      <Card>
        <CardHeader className="flex flex-col gap-4">
          <div>
            <CardTitle>Submissions</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Datasets sent to a team for review. To submit one, open a dataset in My Data and choose
              “Submit to team”.
            </p>
          </div>
          <div className="flex flex-wrap gap-4">
            <Filter label="Team" value={teamId} onChange={(v) => setFilter("team", v)}
              options={[[ALL, "All my teams"], ...teams.map((t): [string, string] => [t.id, t.name])]} />
            <Filter label="Submitted by" value={who} onChange={(v) => setFilter("who", v)}
              options={[["me", "Me"], ["everyone", "Everyone"]]} />
            <Filter label="Status" value={status} onChange={(v) => setFilter("status", v)}
              options={[[ALL, "Any status"], ...Object.entries(SUBMISSION_STATUS)
                .map(([k, v]): [string, string] => [k, v.label])]} />
          </div>
        </CardHeader>
        <CardContent>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Dataset</TableHead>
                <TableHead>Message</TableHead>
                <TableHead className="whitespace-nowrap">Team</TableHead>
                <TableHead className="whitespace-nowrap">Submitted by</TableHead>
                <TableHead className="whitespace-nowrap">Submitted</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows?.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="whitespace-nowrap">
                    <Link to={`/team/submissions/${s.id}`} className="text-primary hover:underline">{s.name}</Link>
                    <span className="block text-xs text-muted-foreground">
                      {getDatasetTypeInfo(s.dataset_type)?.singular}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-0 w-full truncate text-muted-foreground" title={s.message}>
                    {s.message}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{teamName(s.team_id)}</TableCell>
                  <TableCell className="whitespace-nowrap">{memberName(s)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {new Date(s.created_at).toLocaleDateString()}
                  </TableCell>
                  <TableCell><SubmissionStatusBadge status={s.status} /></TableCell>
                </TableRow>
              ))}
              {rows?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground">
                    {teams.length === 0
                      ? <>You aren't in a team yet. <Link to="/team/teams" className="text-primary hover:underline">Create or join one</Link>.</>
                      : "No submissions match these filters."}
                  </TableCell>
                </TableRow>
              )}
              {rows === null && !error && (
                <TableRow><TableCell colSpan={6} className="text-muted-foreground">Loading...</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

function Filter(props: {
  label: string
  value: string
  options: [string, string][]
  onChange: (value: string) => void
}) {
  const id = `filter-${props.label.replace(/\s/g, "-").toLowerCase()}`
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{props.label}</Label>
      <Select value={props.value} onValueChange={props.onChange}>
        <SelectTrigger id={id} className="w-44"><SelectValue /></SelectTrigger>
        <SelectContent>
          {props.options.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  )
}
