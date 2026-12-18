import { supabase } from "@/lib/supabase"
import type { DatasetType } from "@/lib/datasets"

// Team submissions (test feature). See
// supabase/migrations/202612180001_team_submissions.sql for the rules.
// Reads go straight to the tables, which only return rows from your own
// teams. Every write goes through a database function.

function requireSupabase() {
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
    )
  }
  return supabase
}

export interface Team {
  id: string
  name: string
  join_code: string
  created_by: string
  created_at: string
}

export interface TeamMember {
  team_id: string
  user_id: string
  role: "owner" | "member"
  display_name: string
  joined_at: string
}

export type SubmissionStatus = "open" | "merged" | "rejected" | "withdrawn"

export interface Submission {
  id: string
  team_id: string
  submitted_by: string
  source_dataset_id: string | null
  dataset_type: DatasetType
  name: string
  description: string | null
  payload: Record<string, unknown>
  source_updated_at: string
  message: string
  status: SubmissionStatus
  created_at: string
  closed_at: string | null
  closed_by: string | null
}

export type SubmissionSummary = Omit<Submission, "payload">

const SUMMARY_COLUMNS =
  "id,team_id,submitted_by,source_dataset_id,dataset_type,name,description,source_updated_at,message,status,created_at,closed_at,closed_by"

// Plain-language labels: the feature is meant for beginners.
export const SUBMISSION_STATUS: Record<SubmissionStatus, { label: string; hint: string }> = {
  open: { label: "Waiting for review", hint: "A teammate still needs to review this submission." },
  merged: { label: "Merged", hint: "Accepted and added to the team's data." },
  rejected: { label: "Not accepted", hint: "A reviewer decided not to add this to the team's data." },
  withdrawn: { label: "Withdrawn", hint: "The person who submitted it took it back." },
}

// Database functions report problems with a message written for people; keep
// it. Anything else gets a general fallback.
function friendly(error: { message?: string; code?: string }, fallback: string): Error {
  const fromDatabase = ["42501", "22023", "23505", "P0002"].includes(error.code ?? "")
  return new Error(fromDatabase && error.message ? error.message : fallback)
}

export async function listMyTeams(): Promise<Team[]> {
  const { data, error } = await requireSupabase().from("teams")
    .select("*").order("name").order("id")
  if (error) throw friendly(error, "Couldn't load your teams.")
  return data as Team[]
}

// Without a team, lists the members of every team you belong to.
export async function listTeamMembers(teamId?: string): Promise<TeamMember[]> {
  let query = requireSupabase().from("team_members").select("*")
  if (teamId) query = query.eq("team_id", teamId)
  const { data, error } = await query.order("joined_at")
  if (error) throw friendly(error, "Couldn't load team members.")
  return data as TeamMember[]
}

export async function createTeam(name: string): Promise<Team> {
  const { data, error } = await requireSupabase().rpc("create_team", { p_name: name })
  if (error) throw friendly(error, "Couldn't create the team.")
  return data as Team
}

export async function joinTeam(joinCode: string): Promise<Team> {
  const { data, error } = await requireSupabase().rpc("join_team", { p_join_code: joinCode })
  if (error) throw friendly(error, "Couldn't join the team.")
  return data as Team
}

export async function submitDataset(teamId: string, datasetId: string, message: string): Promise<Submission> {
  const { data, error } = await requireSupabase().rpc("submit_dataset", {
    p_team_id: teamId, p_dataset_id: datasetId, p_message: message,
  })
  if (error) throw friendly(error, "Couldn't submit the dataset.")
  return data as Submission
}

export async function withdrawSubmission(id: string): Promise<Submission> {
  const { data, error } = await requireSupabase().rpc("withdraw_submission", { p_submission_id: id })
  if (error) throw friendly(error, "Couldn't withdraw the submission.")
  return data as Submission
}

export interface SubmissionFilter {
  teamId?: string
  submittedBy?: string
  status?: SubmissionStatus
}

export async function listSubmissions(filter: SubmissionFilter = {}): Promise<SubmissionSummary[]> {
  let query = requireSupabase().from("team_submissions").select(SUMMARY_COLUMNS)
  if (filter.teamId) query = query.eq("team_id", filter.teamId)
  if (filter.submittedBy) query = query.eq("submitted_by", filter.submittedBy)
  if (filter.status) query = query.eq("status", filter.status)
  const { data, error } = await query
    .order("created_at", { ascending: false }).order("id").limit(200)
  if (error) throw friendly(error, "Couldn't load submissions.")
  return data as SubmissionSummary[]
}

export async function getSubmission(id: string): Promise<Submission | undefined> {
  const { data, error } = await requireSupabase().from("team_submissions")
    .select("*").eq("id", id).maybeSingle()
  if (error) throw friendly(error, "Couldn't load the submission.")
  return (data as Submission | null) ?? undefined
}
