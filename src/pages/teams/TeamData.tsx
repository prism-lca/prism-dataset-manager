import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { Download, MoreHorizontal, Plus, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { JsonDataViewer } from "@/components/ilcd/json-data-viewer"
import { useConfirm } from "@/components/teams/confirm-dialog"
import { ActivityFeed, ClaimBadge, EmptyState, ErrorText, Notice, Tags } from "@/components/teams/team-ui"
import { DATASET_TYPES, getDatasetTypeInfo, type DatasetType } from "@/lib/datasets"
import {
  can, claimTeamDataset, copyTeamDatasetToMine, downloadFile, formatWhen, getTeamDataset, listTeamActivity, listTeamDatasets,
  listTeamMembers, logTeamExport, parseTags, releaseTeamDataset, removeTeamDataset, setTeamDatasetTags, shortName, teamErrorMessage,
  type TeamActivity, type TeamDataset,
} from "@/lib/teams"
import { cn } from "@/lib/utils"
import { useTeam } from "@/pages/teams/team-context"

const singular = (t: string) => getDatasetTypeInfo(t)?.singular ?? t
const slug = (s: string) => s.replace(/\W+/g, "-").replace(/^-|-$/g, "").toLowerCase()

export function TeamData() {
  const { team, role, userId } = useTeam()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const typeFilter = (params.get("type") ?? "process") as DatasetType | "all"
  const tagFilter = params.get("tag") ?? ""
  const [query, setQuery] = useState("")
  const [data, setData] = useState<TeamDataset[]>([])
  const [emails, setEmails] = useState<Record<string, string>>({})
  const [viewing, setViewing] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { ask, dialog } = useConfirm()

  const load = useCallback(async () => {
    try {
      const [d, m] = await Promise.all([listTeamDatasets(team.id), listTeamMembers(team.id)])
      setData(d)
      setEmails(Object.fromEntries(m.filter(x => x.email).map(x => [x.user_id, x.email as string])))
    } catch (e) { setError(teamErrorMessage(e)) }
  }, [team.id])
  useEffect(() => { void load() }, [load])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: data.length }
    for (const d of data) c[d.type] = (c[d.type] ?? 0) + 1
    return c
  }, [data])
  const allTags = useMemo(() => [...new Set(data.flatMap(d => d.tags))].sort(), [data])
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return data.filter(d => (typeFilter === "all" || d.type === typeFilter) && (!tagFilter || d.tags.includes(tagFilter))
      && (!q || d.name.toLowerCase().includes(q) || (d.description ?? "").toLowerCase().includes(q)))
  }, [data, typeFilter, tagFilter, query])
  const who = (id: string | null) => (id && (id === userId ? "You" : shortName(emails[id]))) || "Former member"
  const setParam = (k: string, v: string) => setParams(p => { if (v) p.set(k, v); else p.delete(k); return p }, { replace: true })

  async function act(action: () => Promise<unknown>, done: string) {
    setError(null); setNotice(null)
    try { await action(); await load(); setNotice(done) } catch (e) { setError(teamErrorMessage(e)) }
  }
  const claim = (d: TeamDataset) => act(() => claimTeamDataset(d.id), `You claimed "${d.name}". Teammates will see you're editing it.`)
  const release = (d: TeamDataset) => d.claimed_by === userId
    ? act(() => releaseTeamDataset(d.id), `Released "${d.name}".`)
    : ask({
      title: `Release ${who(d.claimed_by)}'s claim?`, confirmLabel: "Release claim",
      description: <>{who(d.claimed_by)} claimed <b>{d.name}</b> {d.claimed_at ? formatWhen(d.claimed_at) : ""}. They'll be notified. Use this only if the claim is stale.</>,
      onConfirm: async () => { await releaseTeamDataset(d.id); await load(); setNotice(`Released "${d.name}".`) },
    })
  const copy = (d: TeamDataset) => act(async () => {
    const id = await copyTeamDatasetToMine(d.id)
    setViewing(null)
    navigate(`/open-data/${d.type}/${id}`)
  }, "")

  const filters: { key: DatasetType | "all"; label: string }[] = [
    { key: "process", label: "Processes" }, { key: "flow", label: "Flows" },
    ...DATASET_TYPES.filter(t => t.type !== "process" && t.type !== "flow" && counts[t.type]).map(t => ({ key: t.type, label: t.label })),
    { key: "all", label: "All" },
  ]

  return <>
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Team Data</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">Read-only copies approved by the team. Copy one to My Data to build on it.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setExporting(true)} disabled={!data.length}><Download /> Export</Button>
          <Button asChild><Link to="/open-data/process"><Plus /> Submit a dataset</Link></Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ErrorText error={error} />
        <Notice text={notice} />
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm" role="tablist" aria-label="Dataset type">
            {filters.map(f => <button key={f.key} type="button" role="tab" aria-selected={typeFilter === f.key} onClick={() => setParam("type", f.key)}
              className={cn("rounded-md px-2.5 py-1 text-muted-foreground hover:text-foreground", typeFilter === f.key && "bg-background text-foreground shadow-sm")}>
              {f.label} <span className="text-xs opacity-70">{counts[f.key] ?? 0}</span>
            </button>)}
          </div>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input aria-label="Search team data" placeholder="Search by name" className="pl-8" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
        </div>
        {allTags.length > 0 && <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Tags:</span>
          {["", ...allTags].map(t => <button key={t || "all"} type="button" onClick={() => setParam("tag", t)} aria-pressed={tagFilter === t}
            className={cn("rounded-full border px-2.5 py-0.5", tagFilter === t ? "border-foreground bg-foreground text-background" : "hover:bg-muted")}>{t || "All"}</button>)}
        </div>}
        {rows.length === 0
          ? <EmptyState>{data.length === 0 ? <>No shared data yet. Open one of your datasets and choose <b>Submit to team</b>.</> : "Nothing matches these filters."}</EmptyState>
          : <Table>
            <TableHeader><TableRow>
              <TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>Contributed by</TableHead>
              <TableHead>Version</TableHead><TableHead>Updated</TableHead><TableHead className="text-right">Actions</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {rows.map(d => <TableRow key={d.id}>
                <TableCell className="max-w-72">
                  <button type="button" className="text-left font-medium text-blue-700 hover:underline dark:text-blue-400" onClick={() => setViewing(d.id)}>{d.name}</button>
                  {(d.tags.length > 0 || d.claimed_by) && <div className="mt-1 flex flex-wrap gap-1"><Tags tags={d.tags} />{d.claimed_by && <ClaimBadge who={d.claimed_by === userId ? "You are" : `${who(d.claimed_by)} is`} />}</div>}
                </TableCell>
                <TableCell className="text-muted-foreground">{singular(d.type)}</TableCell>
                <TableCell className="text-muted-foreground">{who(d.contributed_by)}</TableCell>
                <TableCell className="text-muted-foreground">v{d.version}</TableCell>
                <TableCell className="text-muted-foreground">{formatWhen(d.updated_at)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="xs" variant="ghost" onClick={() => copy(d)}>Copy to My Data</Button>
                    {!d.claimed_by && <Button size="xs" variant="ghost" onClick={() => claim(d)}>Claim</Button>}
                    {d.claimed_by === userId && <Button size="xs" variant="ghost" onClick={() => release(d)}>Release</Button>}
                    {d.claimed_by && d.claimed_by !== userId && can.forceRelease(role) && <Button size="xs" variant="ghost" onClick={() => release(d)}>Force release</Button>}
                    <Button size="xs" variant="ghost" aria-label={`More about ${d.name}`} onClick={() => setViewing(d.id)}><MoreHorizontal /></Button>
                  </div>
                </TableCell>
              </TableRow>)}
            </TableBody>
          </Table>}
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          💡 Before changing a shared record, <b>claim</b> it so teammates know you're working on it. Edit your copy in My Data and submit it; once approved, the team copy moves to the next version.
        </p>
      </CardContent>
    </Card>

    {viewing && <DatasetDialog id={viewing} who={who} onClose={() => setViewing(null)}
      onClaim={claim} onRelease={release} onCopy={copy} onChanged={load}
      onRemove={d => ask({
        title: `Remove "${d.name}" from team data?`, destructive: true, confirmLabel: "Remove",
        description: "The contributor's own copy is not affected, and teammates who copied it keep their copies. The contributor will be notified.",
        onConfirm: async () => { await removeTeamDataset(d.id); setViewing(null); await load(); setNotice(`Removed "${d.name}" from team data.`) },
      })} />}
    <ExportDialog open={exporting} onOpenChange={setExporting} all={data} filtered={rows} teamId={team.id} teamName={team.name} emails={emails} />
    {dialog}
  </>
}

function DatasetDialog({ id, who, onClose, onClaim, onRelease, onCopy, onRemove, onChanged }: {
  id: string; who: (id: string | null) => string; onClose: () => void; onChanged: () => Promise<void>
  onClaim: (d: TeamDataset) => Promise<void>; onRelease: (d: TeamDataset) => unknown; onCopy: (d: TeamDataset) => Promise<void>; onRemove: (d: TeamDataset) => void
}) {
  const { team, role, userId } = useTeam()
  const [d, setD] = useState<TeamDataset>()
  const [history, setHistory] = useState<TeamActivity[]>([])
  const [tab, setTab] = useState<"details" | "history">("details")
  const [editingTags, setEditingTags] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const row = await getTeamDataset(id)
    setD(row)
    if (row) setHistory((await listTeamActivity(team.id, 500)).filter(a => a.details?.source_dataset_id === row.source_dataset_id || a.details?.team_dataset_id === row.id))
  }, [id, team.id])
  useEffect(() => { load().catch(e => setError(teamErrorMessage(e))) }, [load])
  const after = async (fn: () => Promise<unknown>) => { setError(null); try { await fn(); await load(); await onChanged() } catch (e) { setError(teamErrorMessage(e)) } }

  return <Dialog open onOpenChange={o => { if (!o) onClose() }}>
    <DialogContent className="max-h-[88vh] overflow-auto sm:max-w-3xl">
      {!d ? <p className="text-sm text-muted-foreground">{error ?? "Loading…"}</p> : <>
        <DialogHeader>
          <DialogTitle>{d.name}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">{singular(d.type)} · v{d.version} <Tags tags={d.tags} /></DialogDescription>
        </DialogHeader>
        {d.claimed_by && <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/30">
          ✏️ {d.claimed_by === userId ? "You are" : `${who(d.claimed_by)} is`} editing this{d.claimed_at && ` (claimed ${formatWhen(d.claimed_at)})`}.
          {d.claimed_by !== userId && " Coordinate with them before submitting changes."}</p>}
        <div className="flex gap-4 border-b text-sm" role="tablist">
          {(["details", "history"] as const).map(t => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cn("-mb-px border-b-2 pb-2 capitalize", tab === t ? "border-foreground" : "border-transparent text-muted-foreground")}>
            {t}{t === "history" && <span className="ml-1 text-xs text-muted-foreground">{history.length}</span>}
          </button>)}
        </div>
        <ErrorText error={error} />
        {tab === "details" ? <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Contributed by</dt><dd>{who(d.contributed_by)}</dd>
            <dt className="text-muted-foreground">Approved by</dt><dd>{who(d.approved_by)}</dd>
            <dt className="text-muted-foreground">Last updated</dt><dd>{formatWhen(d.updated_at)}</dd>
            <dt className="text-muted-foreground">Tags</dt>
            <dd>{editingTags === null
              ? <span className="inline-flex items-center gap-2">{d.tags.length ? <Tags tags={d.tags} /> : "—"}
                {can.editTags(role, d.contributed_by, userId) && <Button size="xs" variant="ghost" onClick={() => setEditingTags(d.tags.join(", "))}>Edit tags</Button>}</span>
              : <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void after(async () => { await setTeamDatasetTags(d.id, parseTags(editingTags)); setEditingTags(null) }) }}>
                <Input aria-label="Tags" value={editingTags} onChange={e => setEditingTags(e.target.value)} placeholder="e.g. T-shirt, Jacket" className="h-8" autoFocus />
                <Button size="sm" type="submit">Save</Button><Button size="sm" variant="ghost" type="button" onClick={() => setEditingTags(null)}>Cancel</Button>
              </form>}</dd>
          </dl>
          {d.description && <p className="text-sm">{d.description}</p>}
          <JsonDataViewer value={d.payload} />
        </> : <ActivityFeed items={history} empty="No history recorded for this dataset." />}
        <DialogFooter className="sm:justify-between">
          <div>{can.removeData(role) && <Button variant="ghost" className="text-destructive" onClick={() => onRemove(d)}>Remove from team</Button>}</div>
          <div className="flex gap-2">
            {!d.claimed_by && <Button variant="outline" onClick={() => after(() => onClaim(d))}>Claim for editing</Button>}
            {d.claimed_by && (d.claimed_by === userId || can.forceRelease(role)) &&
              <Button variant="outline" onClick={() => after(async () => { await onRelease(d) })}>{d.claimed_by === userId ? "Release claim" : "Force release"}</Button>}
            <Button onClick={() => onCopy(d)}>Copy to My Data</Button>
          </div>
        </DialogFooter>
      </>}
    </DialogContent>
  </Dialog>
}

function ExportDialog({ open, onOpenChange, all, filtered, teamId, teamName, emails }: {
  open: boolean; onOpenChange: (o: boolean) => void; all: TeamDataset[]; filtered: TeamDataset[]
  teamId: string; teamName: string; emails: Record<string, string>
}) {
  const [scope, setScope] = useState<"all" | "filtered">("all")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setBusy(true); setError(null)
    try {
      const chosen = scope === "all" ? all : filtered
      const full = await Promise.all(chosen.map(d => getTeamDataset(d.id)))
      const out = {
        team: teamName, exportedAt: new Date().toISOString(), format: "prism-team-json/1",
        datasets: full.filter(Boolean).map(d => ({
          id: d!.source_dataset_id, type: d!.type, name: d!.name, description: d!.description, version: d!.version, tags: d!.tags,
          contributedBy: d!.contributed_by ? emails[d!.contributed_by] ?? null : null, approvedBy: d!.approved_by ? emails[d!.approved_by] ?? null : null,
          payload: d!.payload,
        })),
      }
      downloadFile(`${slug(teamName)}-team-data.json`, JSON.stringify(out, null, 2), "application/json")
      await logTeamExport(teamId, out.datasets.length, "json")
      onOpenChange(false)
    } catch (e) { setError(teamErrorMessage(e)) } finally { setBusy(false) }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Export team data</DialogTitle>
        <DialogDescription>Download approved team datasets as one JSON file, with each record's full data, version, tags and contributor. The export is recorded in the activity log.</DialogDescription>
      </DialogHeader>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">What to export</legend>
        <label className="flex items-center gap-2"><input type="radio" name="scope" checked={scope === "all"} onChange={() => setScope("all")} /> All team data ({all.length} datasets)</label>
        <label className="flex items-center gap-2"><input type="radio" name="scope" checked={scope === "filtered"} onChange={() => setScope("filtered")} /> Current view only ({filtered.length} datasets)</label>
      </fieldset>
      <p className="text-xs text-muted-foreground">To get ILCD, openLCA or other formats, copy the datasets to My Data and use the Export tool.</p>
      <ErrorText error={error} />
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button onClick={run} disabled={busy}><Download /> {busy ? "Preparing…" : "Download"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
