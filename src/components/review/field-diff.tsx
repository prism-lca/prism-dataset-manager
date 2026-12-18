import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { describePath, diffJson, formatValue, type FieldChange } from '@/lib/json-diff'

const LIMIT = 100

/** Table of changed fields between two versions of a dataset. */
export function FieldDiff({ before, after, emptyText = 'No differences.' }: {
  before: unknown; after: unknown; emptyText?: string
}) {
  const [all, setAll] = useState(false)
  const changes: FieldChange[] = diffJson(before, after)
  if (!changes.length) return <p className="text-sm text-muted-foreground">{emptyText}</p>
  const shown = all ? changes : changes.slice(0, LIMIT)
  return <div className="flex flex-col gap-2">
    <div className="overflow-x-auto rounded border">
      <table className="w-full text-xs">
        <thead className="bg-muted/40 text-left">
          <tr><th className="p-2 font-medium">Field</th><th className="p-2 font-medium">Before</th><th className="p-2 font-medium">After</th></tr>
        </thead>
        <tbody>
          {shown.map(c => <tr key={c.path} className="border-t align-top">
            <td className="p-2 font-mono">{describePath(c.path)}</td>
            <td className="max-w-xs break-words p-2 text-red-700 dark:text-red-400"><Clip value={c.before} /></td>
            <td className="max-w-xs break-words p-2 text-green-700 dark:text-green-400"><Clip value={c.after} /></td>
          </tr>)}
        </tbody>
      </table>
    </div>
    {changes.length > LIMIT && !all && <Button size="sm" variant="outline" className="self-start" onClick={() => setAll(true)}>
      Show all {changes.length} changed fields
    </Button>}
  </div>
}

export function Clip({ value }: { value: unknown }) {
  const text = formatValue(value)
  return <span title={text.length > 300 ? text : undefined}>{text.length > 300 ? `${text.slice(0, 300)}…` : text}</span>
}
