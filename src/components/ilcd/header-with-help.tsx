import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/** Ascending/descending toggle for a column; `ascending` is null when the column isn't sorted. */
export interface HeaderSort {
  ascending: boolean | null
  onToggle: () => void
}

/** Table header label with a hover explanation for readers new to LCA, and an optional sort toggle. */
export function HeaderWithHelp({ label, help, sort }: {
  label: string
  help: string
  sort?: HeaderSort
}) {
  const SortIcon = sort?.ascending == null ? ArrowUpDown : sort.ascending ? ArrowUp : ArrowDown
  const next = sort?.ascending === true ? "descending" : "ascending"
  return (
    <span className="inline-flex items-center gap-1">
      <Tooltip>
        <TooltipTrigger className="cursor-help underline decoration-dotted decoration-muted-foreground/60 underline-offset-4">
          {label}
        </TooltipTrigger>
        <TooltipContent
          collisionPadding={12}
          className="block max-w-64 whitespace-normal break-words text-left font-normal"
        >
          {help}
        </TooltipContent>
      </Tooltip>
      {sort && (
        <button
          type="button"
          onClick={sort.onToggle}
          aria-label={`Sort by ${label}, ${next}`}
          title={`Sort ${next}`}
          className={`hover:bg-muted rounded p-0.5 ${sort.ascending == null ? "text-muted-foreground" : "text-foreground"}`}
        >
          <SortIcon className="size-3.5" aria-hidden />
        </button>
      )}
    </span>
  )
}
