import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useConfirm } from "@/components/teams/confirm-dialog"
import { EmptyState, ErrorText, Notice, StatusBadge, Tags } from "@/components/teams/team-ui"
import { getDatasetTypeInfo, type DatasetType } from "@/lib/datasets"
import {
  can, formatWhen, listSubmissionItems, listTeamApprovals, listTeamMembers, listTeamSubmissions, reviewSubmission, shortName,
  teamErrorMessage, withdrawSubmission, type SubmissionApproval, type TeamSubmission,
} from "@/lib/teams"
import { cn } from "@/lib/utils"
import { useTeam } from "@/pages/teams/team-context"

const singular = (t: string) => getDatasetTypeInfo(t)?.singular ?? t

export function TeamReviews() {
  const { team, role, userId, refresh } = useTeam()
  const [view, setView] = useState<"pending" | "reviewed">("pending")
  const [subs, setSubs] = useState<TeamSubmission[]>([])
  const [approvals, setApprovals] = useState<SubmissionApproval[]>([])
  const [emails, setEmails] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { ask, dialog } = useConfirm()
  const reviewer = can.review(role, team)

  const load = useCallback(async () => {
    try {
      const [s, a, m] = await Promise.all([listTeamSubmissions(team.id), listTeamApprovals(team.id), listTeamMembers(team.id)])
      setSubs(s); setApprovals(a)
      setEmails(Object.fromEntries(m.filter(x => x.email).map(x => [x.user_id, x.email as string])))
    } catch (e) { setError(teamErrorMessage(e)) }
  }, [team.id])
  useEffect(() => { void load() }, [load])

  const who = (id: string | null) => (id && (id === userId ? "You" : shortName(emails[id]))) || "Former member"
  const pending = subs.filter(s => s.status === "pending"), reviewed = subs.filter(s => s.status !== "pending")
  const list = view === "pending" ? pending : reviewed
  const approvalsFor = (id: string) => approvals.filter(a => a.submission_id === id).map(a => a.user_id)

  async function act(action: () => Promise<unknown>, done: string) {
    setError(null); setNotice(null)
    try { await action(); await load(); await refresh(); setNotice(done) } catch (e) { setError(teamErrorMessage(e)) }
  }
  const approve = (s: TeamSubmission) => act(async () => {
    const result = await reviewSubmission(s.id, true, "")
    if (result === "approval_recorded") setNotice(`Approved. ${team.approvals_required - approvalsFor(s.id).length - 1} more approval needed.`)
  }, `Approved "${s.name}". It's now in Team Data.`)
  const reject = (s: TeamSubmission) => ask({
    title: `Reject "${s.name}"?`, destructive: true, confirmLabel: "Reject",
    description: <>{who(s.submitted_by)} will be notified with your reason.</>,
    input: { label: "Reason", multiline: true, required: true, placeholder: "e.g. Please add the data source for electricity use.", help: "Be specific so they can fix it and resubmit." },
    onConfirm: async reason => { await reviewSubmission(s.id, false, reason); await load(); await refresh(); setNotice(`Rejected "${s.name}".`) },
  })

  return <Card>
    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
      <div>
        <CardTitle>Reviews</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          {reviewer
            ? <>Each submission needs <b>{team.approvals_required}</b> approval{team.approvals_required === 1 ? "" : "s"} before it's added to Team Data. You can't review your own.</>
            : "An Owner or Admin reviews submissions. You'll get a notification when yours is reviewed."}
        </p>
      </div>
      <Button asChild variant="outline"><Link to="/open-data/process"><Plus /> Submit a dataset</Link></Button>
    </CardHeader>
    <CardContent className="flex flex-col gap-3">
      <div className="flex gap-1 self-start rounded-lg bg-muted p-1 text-sm" role="tablist">
        {([["pending", "Pending", pending.length], ["reviewed", "Reviewed", reviewed.length]] as const).map(([k, l, n]) =>
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
            className={cn("rounded-md px-3 py-1 text-muted-foreground hover:text-foreground", view === k && "bg-background text-foreground shadow-sm")}>
            {l} <span className="text-xs opacity-70">{n}</span></button>)}
      </div>
      <ErrorText error={error} />
      <Notice text={notice} />
      {list.length === 0
        ? <EmptyState>{view === "pending" ? "✅ No submissions waiting." : "Nothing reviewed yet."}</EmptyState>
        : list.map(s => {
          const got = approvalsFor(s.id), isPending = s.status === "pending"
          const mayReview = isPending && reviewer && s.submitted_by !== userId && !got.includes(userId)
          return <article key={s.id} className="rounded-lg border p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-60 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2"><b>{s.name}</b><span className="text-xs text-muted-foreground">{singular(s.type)}</span><StatusBadge status={s.status} /><Tags tags={s.tags} /></div>
                <span className="text-xs text-muted-foreground">
                  Submitted by {who(s.submitted_by)} · {formatWhen(s.created_at)}
                  {!isPending && s.reviewed_at && <> · {s.status} {s.reviewed_by ? `by ${who(s.reviewed_by)} ` : ""}{formatWhen(s.reviewed_at)}</>}
                </span>
                {s.note && <p className="mt-1">💬 “{s.note}”</p>}
                {s.review_note && <p className="text-muted-foreground">Reviewer: “{s.review_note}”</p>}
                {isPending && <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                  Approvals
                  <span className="inline-block h-1.5 w-20 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-emerald-500" style={{ width: `${Math.min(100, got.length / team.approvals_required * 100)}%` }} /></span>
                  {got.length} of {team.approvals_required}{got.length > 0 && ` (${got.map(who).join(", ")})`}
                </div>}
              </div>
              <div className="flex gap-2">
                {mayReview && <><Button size="sm" onClick={() => approve(s)}>Approve</Button>
                  <Button size="sm" variant="outline" className="text-destructive" onClick={() => reject(s)}>Reject</Button></>}
                {isPending && got.includes(userId) && <span className="text-xs text-muted-foreground">You approved</span>}
                {isPending && s.submitted_by === userId && <Button size="sm" variant="ghost" onClick={() => act(() => withdrawSubmission(s.id), `Withdrew "${s.name}".`)}>Withdraw</Button>}
              </div>
            </div>
            <Included id={s.id} />
          </article>
        })}
    </CardContent>
    {dialog}
  </Card>
}

function Included({ id }: { id: string }) {
  const [items, setItems] = useState<{ dataset_id: string; is_root: boolean; type: DatasetType; name: string }[]>()
  return <details className="mt-2" onToggle={e => {
    if ((e.target as HTMLDetailsElement).open && !items) listSubmissionItems(id).then(setItems).catch(() => setItems([]))
  }}>
    <summary className="cursor-pointer text-xs text-muted-foreground">What's included</summary>
    {items && <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
      {[...items].sort((a, b) => Number(b.is_root) - Number(a.is_root)).map(i => <li key={i.dataset_id}>
        {i.name} <span className="opacity-70">({singular(i.type)}{i.is_root ? ", submitted" : ", linked, included automatically"})</span></li>)}
    </ul>}
  </details>
}
