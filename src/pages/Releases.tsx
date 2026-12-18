import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Tag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { createRelease, listReleases, type Release } from '@/lib/releases'
import { submissionErrorMessage } from '@/lib/submissions'
import { selectClass } from '@/lib/utils'
import { useSessionStore } from '@/state/session'
import { teamName, useTeamsStore } from '@/state/teams'

export function Releases() {
  const session = useSessionStore(s => s.session)
  const { teams, roles } = useTeamsStore()
  const navigate = useNavigate()
  const [rows, setRows] = useState<Release[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const adminTeams = teams.filter(t => roles[t.id] === 'admin')
  const [team, setTeam] = useState('')
  const [tag, setTag] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!session) return
    listReleases().then(setRows).catch(e => setError(submissionErrorMessage(e)))
  }, [session])

  if (!session) return <Navigate to="/sign-in" replace />

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    const target = team || adminTeams[0]?.id
    if (!target) return
    if (!window.confirm(`Freeze every ${teamName(teams, target)} dataset as release ${tag}? Releases cannot be edited or deleted, so citations always resolve to the same data.`)) return
    setBusy(true); setError(null)
    try { navigate(`/releases/${(await createRelease(target, tag, name, description)).id}`) }
    catch (err) { setError(submissionErrorMessage(err)) }
    finally { setBusy(false) }
  }

  return <div className="mx-auto flex max-w-5xl flex-col gap-4">
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Tag className="size-5" />Tagged releases</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          A release freezes the exact version of every dataset in a team's collection under a name, so it can be exported
          and cited. Later edits never change a release. Team admins create them.
        </p>
        {adminTeams.length > 0 ? <form onSubmit={handleCreate} className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="flex flex-col gap-2 sm:w-48">
              <Label htmlFor="release-team">Team</Label>
              <select id="release-team" className={selectClass} value={team || adminTeams[0].id} onChange={e => setTeam(e.target.value)}>
                {adminTeams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-2 sm:w-40">
              <Label htmlFor="release-tag">Tag</Label>
              <Input id="release-tag" placeholder="v1.0" value={tag} onChange={e => setTag(e.target.value)} required pattern="[A-Za-z0-9][A-Za-z0-9._\-]{0,39}" title="Letters, digits, dot, dash or underscore" />
            </div>
            <div className="flex flex-1 flex-col gap-2">
              <Label htmlFor="release-name">Name</Label>
              <Input id="release-name" placeholder="Spring 2027 dataset" value={name} onChange={e => setName(e.target.value)} required />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="release-notes">Release notes</Label>
            <Textarea id="release-notes" placeholder="What changed since the last release" value={description} onChange={e => setDescription(e.target.value)} />
          </div>
          <Button type="submit" className="self-start" disabled={busy || !tag.trim() || !name.trim()}>Create release</Button>
        </form> : <p className="text-sm text-muted-foreground">Only team admins can create releases. You can browse, export and cite them.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Table>
          <TableHeader><TableRow><TableHead>Release</TableHead><TableHead>Team</TableHead><TableHead>Datasets</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows?.map(r => <TableRow key={r.id}>
              <TableCell><Link className="text-primary hover:underline" to={`/releases/${r.id}`}>{r.tag} · {r.name}</Link></TableCell>
              <TableCell className="text-muted-foreground">{teamName(teams, r.team_id)}</TableCell>
              <TableCell>{r.dataset_count}</TableCell>
              <TableCell className="text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</TableCell>
            </TableRow>)}
            {rows?.length === 0 && <TableRow><TableCell colSpan={4} className="text-muted-foreground">No releases yet.</TableCell></TableRow>}
            {!rows && !error && <TableRow><TableCell colSpan={4} className="text-muted-foreground">Loading…</TableCell></TableRow>}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  </div>
}
