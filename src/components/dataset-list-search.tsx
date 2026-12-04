import { useEffect, useRef, useState, type FormEvent } from "react"
import { ChevronDown, RefreshCw, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  CLASSIFICATION_SEPARATOR,
  hasActiveFilters,
  type CatalogFacets,
  type ChoiceFilterKey,
  type DatasetFilters,
} from "@/lib/dataset-search"

interface Option { value: string; label: string; depth?: number }

/**
 * Dropdown of checkboxes. `selected === undefined` means every box is ticked
 * ("Select all"); ticking every box again goes back to undefined.
 */
function MultiSelectFilter({ label, plural, options, selected, onChange }: {
  label: string
  plural: string
  options: Option[]
  selected: string[] | undefined
  onChange: (selected: string[] | undefined) => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", close)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", close)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  const empty = options.length === 0
  const all = options.map((o) => o.value)
  const isChecked = (v: string) => selected === undefined || selected.includes(v)
  const allChecked = selected === undefined
  const noneChecked = selected?.length === 0

  function toggle(value: string) {
    const current = selected ?? all
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value]
    onChange(next.length === all.length ? undefined : next)
  }

  const summary = empty ? `${label}: none yet`
    : allChecked ? `All ${plural}`
    : noneChecked ? `No ${plural}`
    : selected.length === 1 ? options.find((o) => o.value === selected[0])?.label.trim() ?? label
    : `${label}: ${selected.length} selected`

  return (
    <div ref={root} className="relative w-full sm:w-48">
      <button
        type="button"
        disabled={empty}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`${label} filter`}
        className={`border-input bg-background flex h-9 w-full items-center justify-between gap-2 rounded-md border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${allChecked ? "" : "border-primary"}`}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="text-muted-foreground size-4 shrink-0" />
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute z-50 mt-1 max-h-72 w-full min-w-56 overflow-y-auto rounded-md border p-1 shadow-md">
          <label className="hover:bg-muted flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm font-medium">
            <input
              type="checkbox"
              className="accent-primary size-4"
              checked={allChecked}
              ref={(el) => { if (el) el.indeterminate = !allChecked && !noneChecked }}
              onChange={() => onChange(allChecked ? [] : undefined)}
            />
            Select all
          </label>
          <div className="bg-border my-1 h-px" />
          {options.map((o) => (
            <label
              key={o.value}
              className="hover:bg-muted flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm"
              style={{ paddingLeft: `${0.5 + (o.depth ?? 0) * 1}rem` }}
            >
              <input
                type="checkbox"
                className="accent-primary size-4"
                checked={isChecked(o.value)}
                onChange={() => toggle(o.value)}
              />
              <span className="truncate">{o.label}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

/** Keyword search, Year / Classification / Location / Type filters, and Refresh for the Process and Flow lists. */
export function DatasetListSearch({ kind, facets, filters, onChange, onRefresh, refreshing, lastUpdated }: {
  kind: "process" | "flow"
  facets: CatalogFacets | null
  filters: DatasetFilters
  onChange: (filters: DatasetFilters) => void
  onRefresh: () => void
  refreshing: boolean
  lastUpdated: Date | null
}) {
  const [text, setText] = useState(filters.keywords ?? "")

  function submit(e: FormEvent) {
    e.preventDefault()
    onChange({ ...filters, keywords: text.trim() || undefined })
  }

  const setChoice = (key: ChoiceFilterKey) => (selected: string[] | undefined) =>
    onChange({ ...filters, [key]: selected })

  const plain = (values: string[] | undefined): Option[] =>
    (values ?? []).map((v) => ({ value: v, label: v }))

  return (
    <div className="mb-4 flex flex-col gap-3">
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Enter one or more keywords to search ${kind === "process" ? "processes" : "flows"}`}
            aria-label="Search keywords"
            className="h-10 pl-8"
          />
        </div>
        <Button type="submit" size="sm" className="h-10">Search</Button>
        <Button type="button" size="icon" variant="outline" className="size-10 shrink-0" onClick={onRefresh}
          disabled={refreshing} aria-label="Refresh"
          title="Refresh: reload the list to see records others just added or changed">
          <RefreshCw className={`size-5 ${refreshing ? "animate-spin" : ""}`} />
        </Button>
      </form>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {kind === "process" && (
          <MultiSelectFilter label="Year" plural="years" options={plain(facets?.years)}
            selected={filters.years} onChange={setChoice("years")} />
        )}
        <MultiSelectFilter
          label="Classification"
          plural="classifications"
          options={(facets?.classifications ?? []).map((path) => ({
            value: path.join(CLASSIFICATION_SEPARATOR),
            label: path[path.length - 1],
            depth: path.length - 1,
          }))}
          selected={filters.classifications}
          onChange={setChoice("classifications")}
        />
        <MultiSelectFilter label="Location" plural="locations" options={plain(facets?.locations)}
          selected={filters.locations} onChange={setChoice("locations")} />
        <MultiSelectFilter label="Type" plural="types" options={plain(facets?.types)}
          selected={filters.datasetTypes} onChange={setChoice("datasetTypes")} />
        {hasActiveFilters(filters) && (
          <Button type="button" size="sm" variant="ghost" onClick={() => { setText(""); onChange({}) }}>
            <X className="size-4" />
            Clear all
          </Button>
        )}
        {lastUpdated && (
          <span className="text-muted-foreground text-xs sm:ml-auto">
            Updated {lastUpdated.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          </span>
        )}
      </div>
    </div>
  )
}
