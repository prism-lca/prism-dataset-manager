/**
 * Shown in every dataset form above Save: flags missing fields and links that
 * are missing or not accessible, while the person is still editing.
 */
import { useEffect, useMemo, useState } from 'react'
import { completenessIssues, findUnreachableReferences, referenceTargets, summarize, type DataIssue } from '@/lib/dataset-checks'
import type { DatasetType } from '@/lib/datasets'
import { IssueList } from './issue-list'

export function PreSaveChecks({ type, value }: { type: DatasetType; value: unknown }) {
  const local = useMemo(() => completenessIssues(type, value), [type, value])
  const refKey = useMemo(() => JSON.stringify(referenceTargets(value)), [value])
  const [remote, setRemote] = useState<DataIssue[]>([])

  // Debounced: only re-query when the set of linked datasets changes.
  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      findUnreachableReferences(value).then(r => { if (!cancelled) setRemote(r) }).catch(() => {})
    }, 600)
    return () => { cancelled = true; window.clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refKey captures the relevant part of value
  }, [refKey])

  const issues = [...remote, ...local]
  const { errors, warnings } = summarize(issues)
  return <details className="rounded-lg border p-3" open={errors > 0}>
    <summary className="cursor-pointer text-sm font-medium">
      Checks before saving: {errors ? `${errors} problem${errors > 1 ? 's' : ''}` : 'no blocking problems'}
      {warnings ? `, ${warnings} warning${warnings > 1 ? 's' : ''}` : ''}
    </summary>
    <div className="mt-3">
      <IssueList issues={issues} okText="Every linked dataset is reachable and key fields are filled in." />
      {errors > 0 && <p className="mt-2 text-xs text-muted-foreground">
        You can still save a draft. A submission with broken links cannot be submitted for review or merged.
      </p>}
    </div>
  </details>
}
