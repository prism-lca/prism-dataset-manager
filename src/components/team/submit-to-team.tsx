import { useEffect, useState } from "react"
import { Link, useParams } from "react-router-dom"
import { Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { getDataset, type Dataset } from "@/lib/datasets"
import { listMyTeams, listSubmissions, submitDataset, type Submission, type SubmissionSummary, type Team } from "@/lib/teams"
import { useSessionStore } from "@/state/session"

// Shown under a dataset's detail page. Only your own My Data datasets can be
// submitted, so for anything else this renders nothing.
export function SubmitToTeam() {
  const { id } = useParams<{ id: string }>()
  const userId = useSessionStore((s) => s.session?.user.id)
  const [dataset, setDataset] = useState<Dataset | null>(null)

  useEffect(() => {
    setDataset(null)
    if (!id || !userId) return
    let cancelled = false
    getDataset(id).then((d) => { if (!cancelled) setDataset(d ?? null) }).catch(() => {})
    return () => { cancelled = true }
  }, [id, userId])

  if (!dataset || dataset.created_by !== userId || dataset.visibility !== "private") return null
  return <SubmitPanel key={dataset.id} dataset={dataset} userId={userId} />
}

function SubmitPanel({ dataset, userId }: { dataset: Dataset; userId: string }) {
  const [teams, setTeams] = useState<Team[] | null>(null)
  const [waiting, setWaiting] = useState<SubmissionSummary[]>([])
  const [open, setOpen] = useState(false)
  const [teamId, setTeamId] = useState("")
  const [message, setMessage] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState<Submission | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([listMyTeams(), listSubmissions({ submittedBy: userId, status: "open" })])
      .then(([myTeams, mine]) => {
        if (cancelled) return
        setTeams(myTeams)
        setWaiting(mine.filter((s) => s.source_dataset_id === dataset.id))
        if (myTeams.length === 1) setTeamId(myTeams[0].id)
      })
      .catch(() => { if (!cancelled) setTeams([]) })
    return () => { cancelled = true }
  }, [dataset.id, userId])

  async function handleSubmit() {
    setSaving(true)
    setError(null)
    try {
      const submission = await submitDataset(teamId, dataset.id, message)
      setDone(submission)
      setWaiting((prev) => [submission, ...prev])
      setOpen(false)
      setMessage("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't submit the dataset.")
    } finally {
      setSaving(false)
    }
  }

  if (teams === null) return null
  const teamName = (tid: string) => teams.find((t) => t.id === tid)?.name ?? "a team"

  return (
    <section className="mx-auto mt-6 flex max-w-4xl flex-col gap-3 rounded-lg border p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-medium">Share with your team</h2>
          <p className="text-sm text-muted-foreground">
            Submitting sends a copy of this dataset, as it is now, to a team for review.
            Your own copy stays in My Data and you can keep editing it.
          </p>
        </div>
        {teams.length > 0 && (
          <Button size="sm" className="self-start sm:self-auto" onClick={() => { setError(null); setOpen(true) }}>
            <Send className="size-4" />
            Submit to team
          </Button>
        )}
      </div>

      {teams.length === 0 && (
        <p className="text-sm">
          You aren't in a team yet. <Link to="/team/teams" className="text-primary hover:underline">Create or join a team</Link> to submit datasets.
        </p>
      )}
      {done && (
        <p className="text-sm" role="status">
          Submitted to {teamName(done.team_id)}.{" "}
          <Link to={`/team/submissions/${done.id}`} className="text-primary hover:underline">View your submission</Link>
        </p>
      )}
      {waiting.length > 0 && !done && (
        <ul className="text-sm text-muted-foreground">
          {waiting.map((s) => (
            <li key={s.id}>
              Waiting for review in {teamName(s.team_id)} ·{" "}
              <Link to={`/team/submissions/${s.id}`} className="text-primary hover:underline">view</Link>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={(o) => { if (!saving) setOpen(o) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit “{dataset.name}”</DialogTitle>
            <DialogDescription>
              Like a pull request on GitHub: the team sees a snapshot of your dataset and your message,
              and a teammate decides whether to merge it into the team's data.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="submit-team">Team</Label>
              <Select value={teamId} onValueChange={setTeamId}>
                <SelectTrigger id="submit-team" className="w-full">
                  <SelectValue placeholder="Choose a team" />
                </SelectTrigger>
                <SelectContent>
                  {teams.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="submit-message">What does this add or change?</Label>
              <Textarea
                id="submit-message"
                maxLength={500}
                placeholder="For example: Added hot-rolled steel process with 2024 energy data"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{message.length} / 500</p>
            </div>
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={saving || !teamId || !message.trim()}>
              {saving ? "Submitting..." : "Submit"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
