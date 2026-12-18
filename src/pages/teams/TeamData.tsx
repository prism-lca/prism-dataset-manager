import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { JsonDataViewer } from "@/components/ilcd/json-data-viewer"
import { ErrorText, StatusBadge } from "@/components/teams/team-ui"
import { DATASET_TYPES, getDatasetTypeInfo, type DatasetType } from "@/lib/datasets"
import {
  can, formatWhen, getTeamDataset, listSubmissionItems, listTeamDatasets, listTeamMembers, listTeamSubmissions,
  removeTeamDataset, reviewSubmission, shortName, teamErrorMessage, withdrawSubmission,
  type TeamDataset, type TeamSubmission,
} from "@/lib/teams"
import { cn } from "@/lib/utils"
import { useTeam } from "@/pages/teams/team-context"

const singular = (t: string) => getDatasetTypeInfo(t)?.singular ?? t

export function TeamData() {
  const { team, role, userId } = useTeam()
  const [params, setParams] = useSearchParams()
  const typeFilter = (params.get("type") ?? "process") as DatasetType | "all"
  const [query, setQuery] = useState("")
  const [data, setData] = useState<TeamDataset[]>([])
  const [subs, setSubs] = useState<TeamSubmission[]>([])
  const [emails, setEmails] = useState<Record<string, string>>({})
  const [viewing, setViewing] = useState<TeamDataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [d, s, m] = await Promise.all([listTeamDatasets(team.id), listTeamSubmissions(team.id), listTeamMembers(team.id)])
      setData(d); setSubs(s)
      setEmails(Object.fromEntries(m.filter(x => x.email).map(x => [x.user_id, x.email as string])))
    } catch (e) { setError(teamErrorMessage(e)) }
  }, [team.id])
  useEffect(() => { void load() }, [load])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: data.length }
    for (const d of data) c[d.type] = (c[d.type] ?? 0) + 1
    return c
  }, [data])
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return data.filter(d => (typeFilter === "all" || d.type === typeFilter)
      && (!q || d.name.toLowerCase().includes(q) || (d.description ?? "").toLowerCase().includes(q)))
  }, [data, typeFilter, query])
  const pending = subs.filter(s => s.status === "pending")
  const history = subs.filter(s => s.status !== "pending").slice(0, 10)
  const who = (id: string | null) => (id && (id === userId ? "You" : shortName(emails[id]))) || "Former member"

  async function act(action: () => Promise<unknown>, done: string) {
    setError(null); setNotice(null)
    try { await action(); await load(); setNotice(done) } catch (e) { setError(teamErrorMessage(e)) }
  }

  async function view(d: TeamDataset) {
    try { setViewing((await getTeamDataset(d.id)) ?? null) } catch (e) { setError(teamErrorMessage(e)) }
  }

  const filters: { key: DatasetType | "all"; label: string }[] = [
    { key: "process", label: "Processes" }, { key: "flow", label: "Flows" },
    ...DATASET_TYPES.filter(t => t.type !== "process" && t.type !== "flow" && counts[t.type]).map(t => ({ key: t.type, label: t.label })),
    { key: "all", label: "All" },
  ]

  return <>
    <Card>
      <CardHeader>
        <CardTitle>Team Data</CardTitle>
        <p className="text-sm text-muted-foreground">
          Processes and flows shared with {team.name}. These are read-only copies approved by an Owner or Admin.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ErrorText error={error} />
        {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm">
            {filters.map(f => <button key={f.key} type="button"
              onClick={() => setParams(p => { p.set("type", f.key); return p }, { replace: true })}
              className={cn("rounded-md px-2.5 py-1 text-muted-foreground hover:text-foreground",
                typeFilter === f.key && "bg-background text-foreground shadow-sm")}>
              {f.label} <span className="text-xs opacity-70">{counts[f.key] ?? 0}</span>
            </button>)}
          </div>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input aria-label="Search team data" placeholder="Search by name" className="pl-8" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
        </div>
        {rows.length === 0
          ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              {data.length === 0
                ? <>No shared data yet. Open one of your datasets and choose <b>Submit to team</b>.</>
                : "Nothing matches this filter."}
            </p>
          : <Table>
            <TableHeader><TableRow>
              <TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>Contributed by</TableHead>
              <TableHead>Version</TableHead><TableHead>Updated</TableHead><TableHead className="text-right">Actions</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {rows.map(d => <TableRow key={d.id}>
                <TableCell className="max-w-72"><button type="button" className="text-left font-medium text-blue-700 hover:underline dark:text-blue-400" onClick={() => view(d)}>{d.name}</button></TableCell>
                <TableCell className="text-muted-foreground">{singular(d.type)}</TableCell>
                <TableCell className="text-muted-foreground">{who(d.contributed_by)}</TableCell>
                <TableCell className="text-muted-foreground">v{d.version}</TableCell>
                <TableCell className="text-muted-foreground">{formatWhen(d.updated_at)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    {d.contributed_by === userId && <Button asChild size="xs" variant="ghost">
                      <Link to={`/open-data/${d.type}/${d.source_dataset_id}`}>My original</Link>
                    </Button>}
                    {can.removeData(role) && <Button size="xs" variant="ghost" className="text-destructive" onClick={() => {
                      if (window.confirm(`Remove "${d.name}" from team data? The contributor's own copy is not affected.`)) {
                        void act(() => removeTeamDataset(d.id), `Removed "${d.name}" from team data.`)
                      }
                    }}>Remove</Button>}
                  </div>
                </TableCell>
              </TableRow>)}
            </TableBody>
          </Table>}
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          To change a shared record, edit your own copy, then submit it again. Once approved, the team copy moves to the next version.
        </p>
      </CardContent>
    </Card>

    <Card id="pending">
      <CardHeader>
        <CardTitle className="text-base">Pending review ({pending.length})</CardTitle>
        <p className="text-sm text-muted-foreground">
          {can.review(role) ? "Approve to add these to Team Data, or reject them with a note." : "An Owner or Admin will review these."}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {pending.length === 0 && <p className="text-sm text-muted-foreground">No submissions waiting.</p>}
        {pending.map(s => <SubmissionRow key={s.id} sub={s} who={who}
          actions={<>
            {can.review(role) && <>
              <Button size="sm" onClick={() => act(() => reviewSubmission(s.id, true, ""), `Approved "${s.name}".`)}>Approve</Button>
              <Button size="sm" variant="outline" className="text-destructive" onClick={() => {
                const note = window.prompt(`Reason for rejecting "${s.name}" (optional):`)
                if (note !== null) void act(() => reviewSubmission(s.id, false, note), `Rejected "${s.name}".`)
              }}>Reject</Button>
            </>}
            {s.submitted_by === userId && <Button size="sm" variant="ghost"
              onClick={() => act(() => withdrawSubmission(s.id), `Withdrew "${s.name}".`)}>Withdraw</Button>}
          </>} />)}
        {history.length > 0 && <details className="mt-2">
          <summary className="cursor-pointer text-sm font-medium">Recently reviewed</summary>
          <div className="mt-2 flex flex-col gap-2">{history.map(s => <SubmissionRow key={s.id} sub={s} who={who} />)}</div>
        </details>}
      </CardContent>
    </Card>

    <Dialog open={!!viewing} onOpenChange={o => { if (!o) setViewing(null) }}>
      <DialogContent className="max-h-[85vh] overflow-auto sm:max-w-3xl">
        {viewing && <>
          <DialogHeader>
            <DialogTitle>{viewing.name}</DialogTitle>
            <DialogDescription>
              {singular(viewing.type)} · v{viewing.version} · contributed by {who(viewing.contributed_by)}
              {viewing.approved_by && <> · approved by {who(viewing.approved_by)}</>}
            </DialogDescription>
          </DialogHeader>
          {viewing.description && <p className="text-sm">{viewing.description}</p>}
          <JsonDataViewer value={viewing.payload} />
        </>}
      </DialogContent>
    </Dialog>
  </>
}

function SubmissionRow({ sub, who, actions }: { sub: TeamSubmission; who: (id: string | null) => string; actions?: React.ReactNode }) {
  const [items, setItems] = useState<{ dataset_id: string; is_root: boolean; type: DatasetType; name: string }[]>()
  return <div className="rounded-lg border p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{sub.name}</span>
          <span className="text-xs text-muted-foreground">{singular(sub.type)}</span>
          <StatusBadge status={sub.status} />
        </div>
        <span className="text-xs text-muted-foreground">
          Submitted by {who(sub.submitted_by)} · {formatWhen(sub.created_at)}
          {sub.reviewed_by && sub.reviewed_at && <> · {sub.status} by {who(sub.reviewed_by)} {formatWhen(sub.reviewed_at)}</>}
        </span>
        {sub.note && <span className="text-xs">“{sub.note}”</span>}
        {sub.review_note && <span className="text-xs text-muted-foreground">Reviewer: “{sub.review_note}”</span>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
    <details className="mt-1" onToggle={e => {
      if ((e.target as HTMLDetailsElement).open && !items) listSubmissionItems(sub.id).then(setItems).catch(() => setItems([]))
    }}>
      <summary className="cursor-pointer text-xs text-muted-foreground">What's included</summary>
      {items && <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
        {items.sort((a, b) => Number(b.is_root) - Number(a.is_root)).map(i => <li key={i.dataset_id}>
          {i.name} <span className="opacity-70">({singular(i.type)}{i.is_root ? ", submitted" : ", linked"})</span>
        </li>)}
      </ul>}
    </details>
  </div>
}
