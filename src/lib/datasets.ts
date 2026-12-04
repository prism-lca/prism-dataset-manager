import { supabase } from "@/lib/supabase"
import {
  buildFacets,
  isSearchableType,
  keywordFilter,
  classificationFilter,
  combineLogic,
  hasEmptySelection,
  PAYLOAD_PATHS,
  type CatalogFacets,
  type CatalogRow,
  type DatasetFilters,
  type DatasetSort,
  DEFAULT_SORT,
} from "@/lib/dataset-search"

function requireSupabase() {
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
    )
  }
  return supabase
}

export type DatasetType =
  | "model"
  | "process"
  | "flow"
  | "flow_property"
  | "unit_group"
  | "source"
  | "contact"

export interface Dataset {
  id: string
  type: DatasetType
  name: string
  description: string | null
  payload: Record<string, unknown>
  created_by: string | null
  visibility: "public" | "private"
  import_batch_id: string | null
  created_at: string
  updated_at: string
  schema_version: number
  source_id: string | null
  source_version: string | null
}

export type DatasetSummary = Pick<Dataset,
  "id" | "type" | "name" | "description" | "created_by" | "visibility" | "created_at"> & {
  /** Extra list-column fields read from the payload (process and flow only). */
  dataset_type?: string | null
  location?: string | null
  reference_year?: string | number | null
}

const SUMMARY_COLUMNS = "id,type,name,description,created_by,visibility,created_at"

// Small payload fields shown as list columns, without transferring whole payloads.
function summaryColumns(type: DatasetType): string {
  if (!isSearchableType(type)) return SUMMARY_COLUMNS
  const p = PAYLOAD_PATHS[type]
  return [SUMMARY_COLUMNS, `dataset_type:${p.type}`, `location:${p.location}`,
    ...(p.year ? [`reference_year:${p.year}`] : [])].join(",")
}

export async function listDatasetSummaries(
  type: DatasetType, page = 0, pageSize = 50, lookahead = false, filters: DatasetFilters = {},
  sort: DatasetSort = DEFAULT_SORT,
): Promise<DatasetSummary[]> {
  let query = requireSupabase().from("datasets")
    .select(summaryColumns(type)).eq("type", type)
  if (isSearchableType(type)) {
    if (hasEmptySelection(filters)) return [] // a filter with every box unticked matches nothing
    const p = PAYLOAD_PATHS[type]
    if (filters.years && p.year) query = query.in(p.year, filters.years)
    if (filters.datasetTypes) query = query.in(p.type, filters.datasetTypes)
    if (filters.locations) query = query.in(p.location, filters.locations)
    const logic = combineLogic([keywordFilter(filters.keywords),
      classificationFilter(p.classification, filters.classifications)])
    if (logic) query = query.or(logic)
  } else {
    const logic = keywordFilter(filters.keywords)
    if (logic) query = query.or(logic)
  }
  const yearPath = isSearchableType(type) ? PAYLOAD_PATHS[type].year : undefined
  if (sort.key === "year" && yearPath) {
    // Records without a year always go last, whichever direction.
    query = query.order(yearPath, { ascending: sort.ascending, nullsFirst: false })
  }
  const byIndex = sort.key === "index" ? sort.ascending : false
  const { data, error } = await query
    .order("created_at", { ascending: byIndex }).order("id", { ascending: byIndex })
    .range(page * pageSize, (page + 1) * pageSize - 1 + Number(lookahead))
  if (error) throw error
  return data as unknown as DatasetSummary[]
}

/**
 * Light scan of every process or flow (no payloads): gives the Index number of
 * each record and the values offered in the Year / Type / Classification filters.
 */
export async function getCatalogFacets(type: DatasetType): Promise<CatalogFacets> {
  if (!isSearchableType(type)) return buildFacets([])
  const p = PAYLOAD_PATHS[type]
  const columns = ["id", "created_at", `dataset_type:${p.type}`, `location:${p.location}`,
    `classification:${p.classification}`,
    ...(p.year ? [`reference_year:${p.year}`] : [])].join(",")
  const rows: CatalogRow[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await requireSupabase().from("datasets")
      .select(columns).eq("type", type).order("created_at").order("id")
      .range(offset, offset + 999)
    if (error) throw error
    rows.push(...data as unknown as CatalogRow[])
    if (data.length < 1000) return buildFacets(rows)
  }
}

export async function listDatasetOptions(type: DatasetType): Promise<DatasetSummary[]> {
  const rows: DatasetSummary[] = []
  for (let page = 0; ; page++) {
    const batch = await listDatasetSummaries(type, page, 500)
    rows.push(...batch)
    if (batch.length < 500) return rows
  }
}

export async function getDatasetDependencies(id: string): Promise<Dataset[]> {
  const rows: Dataset[] = []
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await requireSupabase()
      .rpc("dataset_dependencies", { p_dataset_id: id })
      .order("id").range(offset, offset + pageSize - 1)
    if (error) throw error
    rows.push(...data as Dataset[])
    if (data.length < pageSize) return rows
  }
}

/** Datasets of `type` that reference dataset `id` (reverse of dependencies). */
export async function getDatasetDependents(id: string, type: DatasetType): Promise<Dataset[]> {
  const client = requireSupabase()
  const { data: refs, error } = await client.from("dataset_references")
    .select("source_dataset_id").eq("target_dataset_id", id)
  if (error) throw error
  const sourceIds = [...new Set((refs as { source_dataset_id: string }[])
    .map((r) => r.source_dataset_id))]
  const rows: Dataset[] = []
  for (let i = 0; i < sourceIds.length; i += 200) {
    const { data, error: e } = await client.from("datasets").select("*")
      .eq("type", type).in("id", sourceIds.slice(i, i + 200)).order("name")
    if (e) throw e
    rows.push(...data as Dataset[])
  }
  return rows
}

export interface DatasetTypeInfo {
  type: DatasetType
  label: string
  singular: string
}

export const DATASET_TYPES: DatasetTypeInfo[] = [
  { type: "model", label: "Models", singular: "Model" },
  { type: "process", label: "Processes", singular: "Process" },
  { type: "flow", label: "Flows", singular: "Flow" },
  { type: "flow_property", label: "Flow Properties", singular: "Flow Property" },
  { type: "unit_group", label: "Unit Groups", singular: "Unit Group" },
  { type: "source", label: "Sources", singular: "Source" },
  { type: "contact", label: "Contacts", singular: "Contact" },
]

export function getDatasetTypeInfo(type: string): DatasetTypeInfo | undefined {
  return DATASET_TYPES.find((t) => t.type === type)
}

export async function listDatasets(type: DatasetType): Promise<Dataset[]> {
  const rows: Dataset[] = []
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await requireSupabase().from("datasets")
      .select("*").eq("type", type)
      .order("created_at", { ascending: false }).order("id")
      .range(offset, offset + 499)
    if (error) throw error
    rows.push(...data as Dataset[])
    if (data.length < 500) return rows
  }
}

export async function getDataset(id: string): Promise<Dataset | undefined> {
  const { data, error } = await requireSupabase()
    .from("datasets")
    .select("*")
    .eq("id", id)
    .maybeSingle()
  if (error) throw error
  return data ?? undefined
}

export interface NewDataset {
  type: DatasetType
  name: string
  description: string | null
  payload: Record<string, unknown>
}

export async function createDataset(input: NewDataset): Promise<Dataset> {
  if (!supabase) {
    throw new Error("Supabase is not configured, so datasets can't be added.")
  }
  const { data, error } = await supabase
    .from("datasets")
    .insert(input)
    .select()
    .single()
  if (error) throw error
  return data as Dataset
}

export async function updateDataset(id: string, input: NewDataset, expectedUpdatedAt?: string): Promise<Dataset> {
  if (!supabase) {
    throw new Error("Supabase is not configured, so datasets can't be edited.")
  }
  let query = supabase
    .from("datasets")
    .update(input)
    .eq("id", id)
  if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt)
  const { data, error } = await query
    .select()
    .single()
  if (error?.code === "PGRST116") throw new Error("This dataset changed or is no longer editable. Reload it before saving again.")
  if (error) throw error
  return data as Dataset
}

export async function deleteDataset(id: string): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase is not configured, so datasets can't be deleted.")
  }
  const { error } = await supabase.from("datasets").delete().eq("id", id)
  if (error?.code === "23503") {
    throw new Error("This dataset is still referenced by another dataset. Remove those references before deleting it.")
  }
  if (error) throw error
}
