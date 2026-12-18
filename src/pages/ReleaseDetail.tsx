import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { Copy, Download, Tag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { getDatasetTypeInfo } from '@/lib/datasets'
import { citeRelease, exportRelease, getRelease, listReleaseItems, type Release, type ReleaseItem } from '@/lib/releases'
import { downloadFile } from '@/lib/source-artifacts'
import { submissionErrorMessage } from '@/lib/submissions'
import { listKnownMembers, type TeamMember } from '@/lib/teams'
import { useSessionStore } from '@/state/session'
import { teamName, useTeamsStore } from '@/state/teams'

export function ReleaseDetail() {
  const { id } = useParams<{ id: string }>()
  const session = useSessionStore(s => s.session)
  const teams = useTeamsStore(s => s.teams)
  const [release, setRelease] = useState<Release | null>()
  const [items, setItems] = useState<ReleaseItem[] | null>(null)
  const [members, setMembers] = useState<Map<string, TeamMember>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!id || !session) return
    getRelease(id).then(r => {
      setRelease(r ?? null)
      if (r) listReleaseItems(r.id).then(setItems).catch(e => setError(submissionErrorMessage(e)))
    }).catch(e => setError(submissionErrorMessage(e)))
    listKnownMembers().then(setMembers).catch(() => {})
  }, [id, session])

  if (!session) return <Navigate to="/sign-in" replace />
  if (release === undefined) return error ? <p role="alert" className="text-destructive">{error}</p> : null
  if (release === null) return <p className="text-muted-foreground">Release not found, or you are not in its team.</p>

  const team = teamName(teams, release.team_id) ?? 'Team'
  const citation = citeRelease(release, team)
  const creator = release.created_by === session.user.id ? 'you' : members.get(release.created_by)?.email ?? 'a team admin'

  async function download() {
    setBusy(true); setError(null)
    try { const { blob, filename } = await exportRelease(release!, team); downloadFile(blob, filename) }
    catch (e) { setError(submissionErrorMessage(e)) }
    finally { setBusy(false) }
  }

  return <div className="mx-auto flex max-w-5xl flex-col gap-4">
    <Link to="/releases" className="text-sm text-muted-foreground hover:underline">← Back to releases</Link>
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Tag className="size-5" />{release.name}
          <span className="rounded bg-purple-100 px-1.5 py-0.5 text-xs font-normal text-purple-800 dark:bg-purple-950 dark:text-purple-300">{release.tag}</span>
        </CardTitle>
        <p className="text-xs text-muted-foreground">{team} · frozen {new Date(release.created_at).toLocaleString()} by {creator} · {release.dataset_count} datasets</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {release.description && <p className="whitespace-pre-wrap text-sm">{release.description}</p>}
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Cite this release</p>
          <p className="rounded-lg border bg-muted/30 p-3 text-sm">{citation}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(citation).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000) })}>
              <Copy className="size-3.5" />{copied ? 'Copied' : 'Copy citation'}
            </Button>
            <Button size="sm" disabled={busy} onClick={download}><Download className="size-3.5" />{busy ? 'Preparing…' : 'Export release (JSON)'}</Button>
          </div>
          <p className="text-xs text-muted-foreground">The export contains exactly the versions listed below, whatever has changed since.</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Table>
          <TableHeader><TableRow><TableHead>Dataset</TableHead><TableHead>Type</TableHead><TableHead>Version</TableHead></TableRow></TableHeader>
          <TableBody>
            {items?.map(i => <TableRow key={i.dataset_id}>
              <TableCell><Link className="text-primary hover:underline" to={`/open-data/${i.dataset_type}/${i.dataset_id}`}>{i.name}</Link></TableCell>
              <TableCell className="text-muted-foreground">{getDatasetTypeInfo(i.dataset_type)?.singular}</TableCell>
              <TableCell>v{i.version?.version_no ?? '?'}</TableCell>
            </TableRow>)}
            {!items && <TableRow><TableCell colSpan={3} className="text-muted-foreground">Loading…</TableCell></TableRow>}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  </div>
}
