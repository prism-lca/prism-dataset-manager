import { supabase } from "@/lib/supabase"
import type { Dataset, DatasetSummary, NewDataset } from "@/lib/datasets"

function client() {
  if (!supabase) {
    throw new Error("Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.")
  }
  return supabase
}

/** Turns database error codes from the team RPCs into readable messages. */
function fail(error: { code?: string; message: string }): never {
  if (error.code === "40001") throw new Error(error.message || "The baseline changed. Reload and try again.")
  if (error.code === "23503") {
    throw new Error("This change references a dataset the team can't access. Add that dataset to the baseline first, or reference public data.")
  }
  throw new Error(error.message)
}

export interface Team {
  id: string
  name: string
  description: string | null
  owner_id: string
  created_at: string
}

export interface TeamMember {
  user_id: string
  email: string
  role: "owner" | "member"
  added_at: string
}

export type ChangeStatus = "pending" | "approved" | "rejected" | "withdrawn"

export interface ChangeRequest {
  id: string
  team_id: string
  dataset_id: string
  kind: "add" | "edit"
  base_version: number | null
  name: string | null
  description: string | null
  payload: Record<string, unknown> | null
  message: string | null
  status: ChangeStatus
  submitted_by: string
  created_at: string
  reviewed_by: string | null
  reviewed_at: string | null
  review_note: string | null
  resulting_version: number | null
}

export interface DatasetVersion {
  id: string
  dataset_id: string
  team_id: string
  version: number
  name: string
  description: string | null
  payload: Record<string, unknown>
  change_request_id: string | null
  restored_from_version: number | null
  submitted_by: string | null
  approved_by: string
  note: string | null
  created_at: string
}

export async function listTeams(): Promise<Team[]> {
  const { data, error } = await client().from("teams").select("*").order("created_at")
  if (error) fail(error)
  return data as Team[]
}

export async function getTeam(id: string): Promise<Team | undefined> {
  const { data, error } = await client().from("teams").select("*").eq("id", id).maybeSingle()
  if (error) fail(error)
  return data ?? undefined
}

export async function createTeam(name: string, description: string): Promise<Team> {
  const { data, error } = await client().rpc("create_team", { p_name: name, p_description: description })
  if (error) fail(error)
  return data as Team
}

export async function listTeamMembers(teamId: string): Promise<TeamMember[]> {
  const { data, error } = await client().rpc("list_team_members", { p_team_id: teamId })
  if (error) fail(error)
  return data as TeamMember[]
}

export async function addTeamMember(teamId: string, email: string): Promise<void> {
  const { error } = await client().rpc("add_team_member", { p_team_id: teamId, p_email: email })
  if (error) fail(error)
}

export async function removeTeamMember(teamId: string, userId: string): Promise<void> {
  const { error } = await client().rpc("remove_team_member", { p_team_id: teamId, p_user_id: userId })
  if (error) fail(error)
}

export type TeamDatasetSummary = DatasetSummary & { team_version: number }

export async function listTeamDatasets(teamId: string): Promise<TeamDatasetSummary[]> {
  const { data, error } = await client().from("datasets")
    .select("id,type,name,description,created_by,visibility,team_id,team_version,created_at")
    .eq("team_id", teamId).order("type").order("name")
  if (error) fail(error)
  return data as TeamDatasetSummary[]
}

/** The caller's own private datasets, i.e. the ones they may propose adding. */
export async function listMyPrivateDatasets(userId: string): Promise<DatasetSummary[]> {
  const { data, error } = await client().from("datasets")
    .select("id,type,name,description,created_by,visibility,team_id,created_at")
    .eq("visibility", "private").eq("created_by", userId).order("type").order("name")
  if (error) fail(error)
  return data as DatasetSummary[]
}

export async function listChangeRequests(
  filter: { teamId?: string; datasetId?: string; status?: ChangeStatus },
): Promise<ChangeRequest[]> {
  let query = client().from("dataset_change_requests").select("*")
  if (filter.teamId) query = query.eq("team_id", filter.teamId)
  if (filter.datasetId) query = query.eq("dataset_id", filter.datasetId)
  if (filter.status) query = query.eq("status", filter.status)
  const { data, error } = await query.order("created_at", { ascending: false }).limit(200)
  if (error) fail(error)
  return data as ChangeRequest[]
}

export async function proposeAddToBaseline(teamId: string, datasetId: string, message: string): Promise<void> {
  const { error } = await client().rpc("submit_dataset_change", {
    p_team_id: teamId, p_dataset_id: datasetId, p_kind: "add", p_message: message,
  })
  if (error?.code === "23505") throw new Error("This dataset already has a pending request to join a baseline.")
  if (error) fail(error)
}

export async function submitDatasetEdit(existing: Dataset, input: NewDataset, message = ""): Promise<void> {
  const { error } = await client().rpc("submit_dataset_change", {
    p_team_id: existing.team_id, p_dataset_id: existing.id, p_kind: "edit",
    p_base_version: existing.team_version, p_name: input.name,
    p_description: input.description, p_payload: input.payload, p_message: message,
  })
  if (error) fail(error)
}

export async function withdrawChange(requestId: string): Promise<void> {
  const { error } = await client().rpc("withdraw_dataset_change", { p_request_id: requestId })
  if (error) fail(error)
}

export async function reviewChange(requestId: string, approve: boolean, note: string): Promise<void> {
  const { error } = await client().rpc("review_dataset_change", {
    p_request_id: requestId, p_approve: approve, p_note: note,
  })
  if (error) fail(error)
}

export async function listDatasetVersions(datasetId: string): Promise<DatasetVersion[]> {
  const { data, error } = await client().from("dataset_versions").select("*")
    .eq("dataset_id", datasetId).order("version", { ascending: false })
  if (error) fail(error)
  return data as DatasetVersion[]
}

export async function restoreVersion(datasetId: string, version: number, note: string): Promise<void> {
  const { error } = await client().rpc("restore_dataset_version", {
    p_dataset_id: datasetId, p_version: version, p_note: note,
  })
  if (error) fail(error)
}

/** Top-level keys whose values differ, for a compact "what changed" summary. */
export function changedKeys(before: unknown, after: unknown): string[] {
  const a = (before ?? {}) as Record<string, unknown>
  const b = (after ?? {}) as Record<string, unknown>
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
    .sort()
}
