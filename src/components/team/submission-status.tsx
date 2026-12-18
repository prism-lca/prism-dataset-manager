import { cn } from "@/lib/utils"
import { SUBMISSION_STATUS, type SubmissionStatus } from "@/lib/teams"

const STYLES: Record<SubmissionStatus, string> = {
  open: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  merged: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  rejected: "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100",
  withdrawn: "bg-muted text-muted-foreground",
}

export function SubmissionStatusBadge({ status }: { status: SubmissionStatus }) {
  const info = SUBMISSION_STATUS[status]
  return (
    <span
      title={info.hint}
      className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", STYLES[status])}
    >
      {info.label}
    </span>
  )
}

export function TestFeatureNote() {
  return (
    <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
      Test feature: team submissions are still being built. Reviewing (merge or reject) comes next.
    </p>
  )
}
