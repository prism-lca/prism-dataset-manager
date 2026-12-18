import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { describePath } from '@/lib/json-diff'
import type { DataIssue } from '@/lib/dataset-checks'

const ICON = { error: AlertCircle, warning: AlertTriangle, info: Info }
const COLOR = {
  error: 'text-red-700 dark:text-red-400',
  warning: 'text-amber-700 dark:text-amber-400',
  info: 'text-muted-foreground',
}

export function IssueList({ issues, okText = 'No issues found.', datasetName }: {
  issues: DataIssue[]; okText?: string; datasetName?: (id: string) => string | undefined
}) {
  if (!issues.length) {
    return <p className="flex items-center gap-2 text-sm text-green-700 dark:text-green-400">
      <CheckCircle2 className="size-4" />{okText}
    </p>
  }
  const order = { error: 0, warning: 1, info: 2 }
  return <ul className="flex flex-col gap-1.5">
    {[...issues].sort((a, b) => order[a.severity] - order[b.severity]).map((issue, i) => {
      const Icon = ICON[issue.severity]
      const owner = issue.dataset_id && datasetName?.(issue.dataset_id)
      return <li key={i} className={`flex items-start gap-2 text-sm ${COLOR[issue.severity]}`}>
        <Icon className="mt-0.5 size-4 shrink-0" />
        <span>
          {owner && <strong>{owner}: </strong>}
          {issue.message}
          {issue.path && <span className="ml-1 font-mono text-xs text-muted-foreground">({describePath(issue.path)})</span>}
        </span>
      </li>
    })}
  </ul>
}
