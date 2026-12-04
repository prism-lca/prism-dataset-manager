import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { JsonDataViewer } from "@/components/ilcd/json-data-viewer"
import { getDataset } from "@/lib/datasets"
import { changedKeys, reviewChange, withdrawChange, type ChangeRequest } from "@/lib/teams"

const STATUS_LABEL: Record<ChangeRequest["status"], string> = {
  pending: "Pending", approved: "Approved", rejected: "Rejected", withdrawn: "Withdrawn",
}

export function ChangeRequestCard({ request: r, datasetName, submitterEmail, reviewerEmail, canReview, canWithdraw, onChanged }: {
  request: ChangeRequest
  datasetName: string
  submitterEmail: string
  reviewerEmail: string
  canReview: boolean
  canWithdraw: boolean
  onChanged: () => Promise<void> | void
}) {
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [diff, setDiff] = useState<string[] | null>(null)

  async function act(fn: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try { await fn(); await onChanged() }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong.") }
    finally { setBusy(false) }
  }

  async function showDiff() {
    const current = await getDataset(r.dataset_id)
    const keys = changedKeys(current?.payload, r.payload)
    if (current && current.name !== r.name) keys.unshift("name")
    if (current && (current.description ?? null) !== (r.description ?? null)) keys.unshift("description")
    setDiff(keys)
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">
          {r.kind === "add" ? "Add to baseline" : `Edit (based on v${r.base_version})`}: {r.kind === "edit" && r.name ? r.name : datasetName}
        </p>
        <span className="text-muted-foreground text-xs">
          {STATUS_LABEL[r.status]}{r.resulting_version ? ` → v${r.resulting_version}` : ""}
        </span>
      </div>
      <p className="text-muted-foreground text-xs">
        By {submitterEmail} · {new Date(r.created_at).toLocaleString()}
        {r.reviewed_at && ` · Reviewed by ${reviewerEmail} ${new Date(r.reviewed_at).toLocaleString()}`}
      </p>
      {r.message && <p className="text-sm">“{r.message}”</p>}
      {r.review_note && <p className="text-sm">Owner note: {r.review_note}</p>}

      {r.kind === "edit" && r.status === "pending" && (
        <details onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !diff) showDiff() }}>
          <summary className="cursor-pointer text-sm">Review proposed content</summary>
          <div className="mt-2 flex flex-col gap-2">
            {diff && <p className="text-muted-foreground text-xs">
              {diff.length ? `Changed sections: ${diff.join(", ")}` : "No differences from the current baseline."}
            </p>}
            <JsonDataViewer value={r.payload} />
          </div>
        </details>
      )}

      {r.status === "pending" && (canReview || canWithdraw) && (
        <div className="flex flex-wrap items-center gap-2">
          {canReview && (
            <>
              <Input aria-label="Review note" placeholder="Note (optional)" className="max-w-xs" value={note}
                onChange={(e) => setNote(e.target.value)} />
              <Button size="sm" disabled={busy} onClick={() => act(() => reviewChange(r.id, true, note))}>Approve</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => reviewChange(r.id, false, note))}>Reject</Button>
            </>
          )}
          {canWithdraw && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => withdrawChange(r.id))}>Withdraw</Button>
          )}
        </div>
      )}
      {error && <p className="text-destructive text-sm" role="alert">{error}</p>}
    </div>
  )
}
