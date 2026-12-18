import { useEffect, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ErrorText } from "@/components/teams/team-ui"
import { teamErrorMessage, updateTeam } from "@/lib/teams"
import { useTeam } from "@/pages/teams/team-context"

export function EditTeamDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { team, refresh } = useTeam()
  const [name, setName] = useState(team.name)
  const [description, setDescription] = useState(team.description)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (open) { setName(team.name); setDescription(team.description); setError(null) } }, [open, team])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await updateTeam(team.id, name, description); await refresh(); onOpenChange(false) }
    catch (err) { setError(teamErrorMessage(err)) } finally { setBusy(false) }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Edit team</DialogTitle>
          <DialogDescription>Changes are recorded in the activity log.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="edit-name">Team name</Label>
          <Input id="edit-name" value={name} onChange={e => setName(e.target.value)} maxLength={200} required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="edit-desc">Description</Label>
          <Textarea id="edit-desc" value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} rows={4} />
        </div>
        <ErrorText error={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
