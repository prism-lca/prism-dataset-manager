import { useEffect, useState } from "react"
import { Link, useParams } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { JsonDataViewer } from "@/components/ilcd/json-data-viewer"
import { SubmissionStatusBadge, TestFeatureNote } from "@/components/team/submission-status"
import { getDatasetTypeInfo } from "@/lib/datasets"
import {
  getSubmission,
  listMyTeams,
  listTeamMembers,
  SUBMISSION_STATUS,
  withdrawSubmission,
  type Submission,
  type Team,
  type TeamMember,
} from "@/lib/teams"
import { useSessionStore } from "@/state/session"

export function SubmissionDetail() {
  const { id } = useParams<{ id: string }>()
  const userId = useSessionStore((s) => s.session?.user.id)
  const [submission, setSubmission] = useState<Submission | null | undefined>(undefined)
  const [team, setTeam] = useState<Team | undefined>()
  const [members, setMembers] = useState<TeamMember[]>([])
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id || !userId) return
    let cancelled = false
    setSubmission(undefined)
    getSubmission(id).then(async (s) => {
      if (cancelled) return
      setSubmission(s ?? null)
      if (!s) return
      const [teams, people] = await Promise.all([listMyTeams(), listTeamMembers(s.team_id)])
      if (!cancelled) { setTeam(teams.find((t) => t.id === s.team_id)); setMembers(people) }
    }).catch(() => { if (!cancelled) setSubmission(null) })
    return () => { cancelled = true }
  }, [id, userId])

  if (!userId) {
    return (
      <p className="text-muted-foreground">
        <Link to="/sign-in" className="text-primary hover:underline">Sign in</Link> to see this submission.
      </p>
    )
  }
  if (submission === undefined) return null
  if (submission === null) {
    return <p className="text-muted-foreground">Not found, or you aren't a member of its team.</p>
  }

  const s = submission
  const typeInfo = getDatasetTypeInfo(s.dataset_type)
  const nameOf = (uid: string | null) => uid === userId ? "You"
    : members.find((m) => m.user_id === uid)?.display_name || "A teammate"
  const mine = s.submitted_by === userId

  async function handleWithdraw() {
    setBusy(true)
    setError(null)
    try {
      setSubmission(await withdrawSubmission(s.id))
      setConfirming(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't withdraw the submission.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link to="/team/submissions" className="text-sm text-muted-foreground hover:underline">
        ← Back to Submissions
      </Link>
      <TestFeatureNote />
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>{s.name}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {typeInfo?.singular} · submitted to {team?.name ?? "your team"}
            </p>
          </div>
          <SubmissionStatusBadge status={s.status} />
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <blockquote className="border-l-4 pl-4">
            <p className="whitespace-pre-wrap">{s.message}</p>
            <footer className="mt-1 text-sm text-muted-foreground">
              {nameOf(s.submitted_by)} · {new Date(s.created_at).toLocaleString()}
            </footer>
          </blockquote>

          <p className="text-sm text-muted-foreground">{SUBMISSION_STATUS[s.status].hint}
            {s.closed_at && ` (${nameOf(s.closed_by)}, ${new Date(s.closed_at).toLocaleString()})`}
          </p>

          {s.description && (
            <div>
              <p className="text-sm font-medium">Description</p>
              <p className="text-sm text-muted-foreground">{s.description}</p>
            </div>
          )}

          <div>
            <p className="text-sm font-medium">Original dataset</p>
            <p className="flex flex-col gap-1 text-sm text-muted-foreground">
              {s.source_dataset_id && mine ? (
                <Link to={`/open-data/${s.dataset_type}/${s.source_dataset_id}`} className="self-start text-primary hover:underline">
                  Open your copy in My Data
                </Link>
              ) : <span>{s.source_dataset_id ? "Kept in the submitter's My Data." : "The original has since been deleted."}</span>}
              <span>
                This submission is a snapshot of the dataset as last saved on{" "}
                {new Date(s.source_updated_at).toLocaleString()}. Later changes to the original don't change it.
              </span>
            </p>
          </div>

          {mine && s.status === "open" && (
            <div className="flex flex-col gap-2">
              <Button variant="outline" size="sm" className="self-start" onClick={() => { setError(null); setConfirming(true) }}>
                Withdraw submission
              </Button>
              <p className="text-xs text-muted-foreground">
                To send an updated version, withdraw this one and submit your dataset again.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <details className="rounded-lg border p-5">
        <summary className="cursor-pointer font-medium">Submitted data (snapshot)</summary>
        <div className="mt-4"><JsonDataViewer value={s.payload} /></div>
      </details>

      <Dialog open={confirming} onOpenChange={(o) => { if (!busy) setConfirming(o) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Withdraw this submission?</DialogTitle>
            <DialogDescription>
              The team won't review it. Your dataset stays in My Data, and you can submit it again later.
            </DialogDescription>
          </DialogHeader>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button>
            <Button variant="destructive" onClick={handleWithdraw} disabled={busy}>
              {busy ? "Withdrawing..." : "Withdraw"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
