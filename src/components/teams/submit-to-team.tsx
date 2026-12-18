import { useEffect, useState, type FormEvent } from "react"
import { Link, useParams } from "react-router-dom"
import { Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ErrorText } from "@/components/teams/team-ui"
import { getDataset, getDatasetDependencies, type Dataset } from "@/lib/datasets"
import { parseTags, submitDatasetToTeam, teamErrorMessage } from "@/lib/teams"
import { Input } from "@/components/ui/input"
import { useSessionStore } from "@/state/session"
import { useTeamsStore } from "@/state/teams"

/** "Submit to team" bar shown on detail pages of datasets the viewer owns. */
export function SubmitToTeam() {
  const { id } = useParams<{ id: string }>()
  const userId = useSessionStore(s => s.session?.user.id)
  const teams = useTeamsStore(s => s.teams)
  const [dataset, setDataset] = useState<Dataset | null>(null)
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState<{ teamId: string; teamName: string } | null>(null)

  useEffect(() => {
    setDataset(null); setDone(null)
    if (id && userId) getDataset(id).then(d => setDataset(d ?? null)).catch(() => setDataset(null))
  }, [id, userId])

  if (!dataset || !userId || dataset.created_by !== userId) return null

  return <div className="mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
    {done
      ? <span>Submitted to <b>{done.teamName}</b> for review. <Link className="underline" to={`/teams/${done.teamId}/reviews`}>View in Reviews</Link></span>
      : <span className="text-muted-foreground">This is your dataset. Share it with a team for review.</span>}
    {teams.length > 0
      ? <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Send /> Submit to team</Button>
      : <Link className="text-xs underline" to="/teams">Create or join a team to share it</Link>}
    <SubmitDialog dataset={dataset} open={open} onOpenChange={setOpen} onDone={setDone} />
  </div>
}

function SubmitDialog({ dataset, open, onOpenChange, onDone }: {
  dataset: Dataset; open: boolean; onOpenChange: (o: boolean) => void
  onDone: (d: { teamId: string; teamName: string }) => void
}) {
  const { teams } = useTeamsStore()
  const userId = useSessionStore(s => s.session?.user.id)
  const [teamId, setTeamId] = useState("")
  const [note, setNote] = useState("")
  const [tags, setTags] = useState("")
  const [linked, setLinked] = useState<Dataset[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setTeamId(t => t || teams[0]?.id || ""); setNote(""); setTags(""); setError(null)
    // Private datasets you own that this one depends on travel with it.
    getDatasetDependencies(dataset.id)
      .then(deps => setLinked(deps.filter(d => d.visibility === "private" && d.created_by === userId)))
      .catch(() => setLinked([]))
  }, [open, dataset.id, teams, userId])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      await submitDatasetToTeam(teamId, dataset.id, note, parseTags(tags))
      onDone({ teamId, teamName: teams.find(t => t.id === teamId)?.name ?? "the team" })
      onOpenChange(false)
    } catch (err) { setError(teamErrorMessage(err)) } finally { setBusy(false) }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Submit to team</DialogTitle>
          <DialogDescription>
            Teammates review <b>{dataset.name}</b> before it appears in Team Data, and are notified now. Your own copy stays private and editable.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="submit-team">Team</Label>
          <select id="submit-team" className="h-9 rounded-md border bg-background px-2 text-sm" value={teamId} onChange={e => setTeamId(e.target.value)}>
            {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        {linked && linked.length > 0 && <div className="flex flex-col gap-1">
          <Label>Also included automatically</Label>
          <ul className="max-h-32 list-inside list-disc overflow-auto text-sm text-muted-foreground">
            {linked.map(d => <li key={d.id}>{d.name} <span className="text-xs">({d.type.replace("_", " ")})</span></li>)}
          </ul>
          <p className="text-xs text-muted-foreground">Your private flows, units and other linked records are included so the team copy stays complete. Public records are linked, not copied.</p>
        </div>}
        <div className="flex flex-col gap-2">
          <Label htmlFor="submit-tags">Tags (optional)</Label>
          <Input id="submit-tags" value={tags} onChange={e => setTags(e.target.value)} placeholder="e.g. T-shirt, Jacket" />
          <p className="text-xs text-muted-foreground">Helps the team filter data by product or project. Separate with commas.</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="submit-note">Note for reviewers (optional)</Label>
          <Textarea id="submit-note" rows={3} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} placeholder="What changed, sources used, anything to check…" />
        </div>
        <ErrorText error={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={busy || !teamId}>{busy ? "Submitting…" : "Submit for review"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
