import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import { ROLE_LABELS, activityCategory, formatWhen, shortName, type TeamActivity, type TeamRole } from "@/lib/teams"

const ROLE_STYLES: Record<TeamRole | "invited", string> = {
  owner: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200",
  admin: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200",
  member: "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200",
  invited: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
}

export function RoleBadge({ role }: { role: TeamRole | "invited" }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", ROLE_STYLES[role])}>
    {role === "invited" ? "Invited" : ROLE_LABELS[role]}
  </span>
}

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  rejected: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
  withdrawn: "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300",
}
export function StatusBadge({ status }: { status: string }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize", STATUS_STYLES[status])}>
    {status === "pending" ? "Pending review" : status}
  </span>
}

const DOT: Record<string, string> = {
  team: "bg-violet-500", member: "bg-sky-500", invitation: "bg-amber-500", submission: "bg-orange-500", data: "bg-emerald-500",
}

export function ActivityFeed({ items, empty = "No activity yet." }: { items: TeamActivity[]; empty?: ReactNode }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>
  return <ul className="flex flex-col">
    {items.map(a => <li key={a.id} className="flex items-start gap-3 border-b py-2.5 text-sm last:border-b-0">
      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT[activityCategory(a.action)] ?? "bg-neutral-400")} />
      <span className="flex-1"><b className="font-medium">{shortName(a.actor_email)}</b> {a.summary}</span>
      <time className="shrink-0 text-xs text-muted-foreground" dateTime={a.created_at} title={new Date(a.created_at).toLocaleString()}>
        {formatWhen(a.created_at)}
      </time>
    </li>)}
  </ul>
}

export function ErrorText({ error }: { error: string | null }) {
  return error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null
}

export function Tags({ tags }: { tags: string[] | null | undefined }) {
  if (!tags?.length) return null
  return <span className="inline-flex flex-wrap gap-1">{tags.map(t =>
    <span key={t} className="rounded-md bg-slate-100 px-1.5 text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-200">{t}</span>)}</span>
}

export function ClaimBadge({ who }: { who: string }) {
  return <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 text-[11px] text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">✏️ {who} editing</span>
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</div>
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="mb-2 flex items-center justify-between gap-2">
    <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h3>{action}
  </div>
}

export function Notice({ text }: { text: string | null }) {
  return text ? <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{text}</p> : null
}
