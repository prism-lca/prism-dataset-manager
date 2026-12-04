// Search and filter helpers for the Process and Flow lists.
// Pure functions only (no Supabase calls) so they're easy to test.

export type SearchableType = "process" | "flow"

export function isSearchableType(type: string): type is SearchableType {
  return type === "process" || type === "flow"
}

/** JSON paths (PostgREST syntax) of the payload fields used by list columns and filters. */
export const PAYLOAD_PATHS: Record<SearchableType, {
  type: string
  location: string
  year?: string
  classification: string
}> = {
  process: {
    type: "payload->modellingAndValidation->>typeOfDataSet",
    location: "payload->processInformation->geography->>location",
    year: "payload->processInformation->time->>referenceYear",
    classification: "payload->processInformation->dataSetInformation->classification",
  },
  flow: {
    type: "payload->modellingAndValidation->>typeOfDataSet",
    location: "payload->flowInformation->geography->>locationOfSupply",
    classification: "payload->flowInformation->dataSetInformation->classification",
  },
}

/**
 * Multi-choice filters. For each filter, `undefined` means "Select all" (no
 * filtering); an array lists the chosen values; an empty array matches nothing.
 */
export interface DatasetFilters {
  /** One or more keywords; every keyword must appear in the name or description. */
  keywords?: string
  years?: string[]
  /** Classification paths joined with " / ", e.g. "Agriculture / Aquaculture". */
  classifications?: string[]
  locations?: string[]
  datasetTypes?: string[]
}

export type ChoiceFilterKey = "years" | "classifications" | "locations" | "datasetTypes"
const CHOICE_KEYS: ChoiceFilterKey[] = ["years", "classifications", "locations", "datasetTypes"]

export const CLASSIFICATION_SEPARATOR = " / "

/** List order. Index = order records were added (created_at); Year = reference year. */
export interface DatasetSort {
  key: "index" | "year"
  ascending: boolean
}

/** Default: newest first, the highest Index at the top. */
export const DEFAULT_SORT: DatasetSort = { key: "index", ascending: false }

export function splitKeywords(text: string | undefined): string[] {
  return (text ?? "").trim().split(/\s+/).filter(Boolean)
}

/** Quote a value for a PostgREST logic-tree filter so commas/parentheses are safe. */
function quote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
}

/**
 * PostgREST logic tree requiring every keyword to match the name or the
 * description (case-insensitive). Returns undefined when there are no keywords.
 */
export function keywordFilter(keywords: string | undefined): string | undefined {
  const words = splitKeywords(keywords).map((w) => w.replace(/[*%]/g, ""))
    .filter(Boolean)
  if (words.length === 0) return undefined
  const perWord = words.map((w) => {
    const pattern = quote(`*${w}*`)
    return `or(name.ilike.${pattern},description.ilike.${pattern})`
  })
  return `and(${perWord.join(",")})`
}

/** Logic tree matching any of the chosen classification paths (a parent includes its children). */
export function classificationFilter(path: string, keys: string[] | undefined): string | undefined {
  if (!keys?.length) return undefined
  const parts = keys.map((k) =>
    `${path}.cs.${quote(JSON.stringify(k.split(CLASSIFICATION_SEPARATOR)))}`)
  return `or(${parts.join(",")})`
}

/** Combine logic trees into one value for a single `.or()` call (PostgREST allows only one). */
export function combineLogic(parts: (string | undefined)[]): string | undefined {
  const present = parts.filter((p): p is string => Boolean(p))
  return present.length ? `and(${present.join(",")})` : undefined
}

/** Raw facet row: just enough to build filter options and the Index numbers. */
export interface CatalogRow {
  id: string
  created_at: string
  dataset_type?: string | null
  location?: string | null
  reference_year?: string | number | null
  classification?: unknown
}

export interface CatalogFacets {
  /** Dataset id -> position in the order records were added (oldest = 1). */
  indexById: Map<string, number>
  years: string[]
  types: string[]
  locations: string[]
  /** Every classification path and its parents, e.g. "Agriculture", "Agriculture / Aquaculture". */
  classifications: string[][]
}

export function buildFacets(rows: CatalogRow[]): CatalogFacets {
  const ordered = [...rows].sort((a, b) =>
    a.created_at === b.created_at ? a.id.localeCompare(b.id) : a.created_at.localeCompare(b.created_at))
  const indexById = new Map(ordered.map((r, i) => [r.id, i + 1]))

  const years = new Set<string>()
  const types = new Set<string>()
  const locations = new Set<string>()
  const classifications = new Map<string, string[]>()
  for (const r of rows) {
    if (r.reference_year !== null && r.reference_year !== undefined && `${r.reference_year}` !== "") {
      years.add(`${r.reference_year}`)
    }
    if (r.dataset_type) types.add(r.dataset_type)
    if (r.location) locations.add(r.location)
    const path = Array.isArray(r.classification)
      ? r.classification.filter((c): c is string => typeof c === "string" && c !== "")
      : []
    for (let i = 1; i <= path.length; i++) {
      const prefix = path.slice(0, i)
      classifications.set(prefix.join(" / "), prefix)
    }
  }
  return {
    indexById,
    years: [...years].sort((a, b) => b.localeCompare(a)),
    types: [...types].sort(),
    locations: [...locations].sort(),
    classifications: [...classifications.entries()]
      .sort(([a], [b]) => a.localeCompare(b)).map(([, path]) => path),
  }
}

export function hasActiveFilters(f: DatasetFilters): boolean {
  return splitKeywords(f.keywords).length > 0 || CHOICE_KEYS.some((k) => f[k] !== undefined)
}

/** True when a filter has every box unticked, so nothing can match. */
export function hasEmptySelection(f: DatasetFilters): boolean {
  return CHOICE_KEYS.some((k) => f[k]?.length === 0)
}
