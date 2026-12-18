import { supabase } from "@/lib/supabase"
import type { DatasetType } from "@/lib/datasets"

function db() {
  if (!supabase) {
    throw new Error("Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.")
  }
  return supabase
}

export type TeamRole = "owner" | "admin" | "member"

export interface Team {
  id: string
  name: string
  description: string
  created_by: string
  created_at: string
  updated_at: string
}
export interface TeamMember {
  team_id: string
  user_id: string
  role: TeamRole
  email: string | null
  joined_at: string
}
export interface TeamInvitation {
  id: string
  team_id: string
  email: string
  role: "admin" | "member"
  invited_by: string
  status: "pending" | "accepted" | "declined" | "cancelled"
  created_at: string
  responded_at: string | null
}
export interface TeamDataset {
  id: string
  team_id: string
  source_dataset_id: string
  type: DatasetType
  name: string
  description: string | null
  payload: Record<string, unknown>
  contributed_by: string | null
  approved_by: string | null
  version: number
  created_at: string
  updated_at: string
}
export interface TeamSubmission {
  id: string
  team_id: string
  dataset_id: string
  type: DatasetType
  name: string
  note: string
  submitted_by: string
  status: "pending" | "approved" | "rejected" | "withdrawn"
  reviewed_by: string | null
  review_note: string
  created_at: string
  reviewed_at: string | null
}
export interface TeamActivity {
  id: number
  team_id: string
  actor_id: string | null
  actor_email: string | null
  action: string
  summary: string
  details: Record<string, unknown>
  created_at: string
}

// ---- Role permissions (mirrors the checks in the database functions) ----

export const ROLE_LABELS: Record<TeamRole, string> = { owner: "Owner", admin: "Admin", member: "Member" }

export const can = {
  editTeam: (r?: TeamRole) => r === "owner",
  deleteTeam: (r?: TeamRole) => r === "owner",
  changeRoles: (r?: TeamRole) => r === "owner",
  invite: (r?: TeamRole) => r === "owner" || r === "admin",
  inviteAdmins: (r?: TeamRole) => r === "owner",
  review: (r?: TeamRole) => r === "owner" || r === "admin",
  removeData: (r?: TeamRole) => r === "owner" || r === "admin",
  removeMember: (r: TeamRole | undefined, target: TeamRole) =>
    target !== "owner" && (r === "owner" || (r === "admin" && target === "member")),
}

export const PERMISSIONS: { action: string; roles: TeamRole[] }[] = [
  { action: "View team, members, data and activity", roles: ["owner", "admin", "member"] },
  { action: "Submit a dataset for review", roles: ["owner", "admin", "member"] },
  { action: "Leave the team", roles: ["admin", "member"] },
  { action: "Invite people / cancel invitations", roles: ["owner", "admin"] },
  { action: "Approve or reject submissions", roles: ["owner", "admin"] },
  { action: "Remove Members", roles: ["owner", "admin"] },
  { action: "Remove shared datasets", roles: ["owner", "admin"] },
  { action: "Invite Admins, change roles, remove Admins", roles: ["owner"] },
  { action: "Edit team name and description", roles: ["owner"] },
  { action: "Transfer ownership or delete the team", roles: ["owner"] },
]

// ---- Reads ----

export async function listMyTeams(): Promise<Team[]> {
  const { data, error } = await db().from("teams").select("*").order("name")
  if (error) throw error
  return data as Team[]
}

export async function getTeam(id: string): Promise<Team | undefined> {
  const { data, error } = await db().from("teams").select("*").eq("id", id).maybeSingle()
  if (error) throw error
  return (data ?? undefined) as Team | undefined
}

export async function listMyRoles(userId: string): Promise<Record<string, TeamRole>> {
  const { data, error } = await db().from("team_members").select("team_id, role").eq("user_id", userId)
  if (error) throw error
  return Object.fromEntries((data as { team_id: string; role: TeamRole }[]).map(r => [r.team_id, r.role]))
}

export async function listTeamMembers(teamId: string): Promise<TeamMember[]> {
  const { data, error } = await db().from("team_members").select("*").eq("team_id", teamId).order("joined_at")
  if (error) throw error
  const order: Record<TeamRole, number> = { owner: 0, admin: 1, member: 2 }
  return (data as TeamMember[]).sort((a, b) => order[a.role] - order[b.role])
}

export async function listMemberCounts(): Promise<Record<string, number>> {
  const { data, error } = await db().from("team_members").select("team_id")
  if (error) throw error
  const counts: Record<string, number> = {}
  for (const r of data as { team_id: string }[]) counts[r.team_id] = (counts[r.team_id] ?? 0) + 1
  return counts
}

/** Pending invitations sent to the signed-in user's email. */
export async function listMyInvitations(email: string): Promise<(TeamInvitation & { team: Pick<Team, "name" | "description"> | null })[]> {
  const { data, error } = await db().from("team_invitations")
    .select("*, team:teams(name, description)")
    .eq("email", email.toLowerCase()).eq("status", "pending").order("created_at", { ascending: false })
  if (error) throw error
  return data as (TeamInvitation & { team: Pick<Team, "name" | "description"> | null })[]
}

export async function listPendingInvitations(teamId: string): Promise<TeamInvitation[]> {
  const { data, error } = await db().from("team_invitations").select("*")
    .eq("team_id", teamId).eq("status", "pending").order("created_at")
  if (error) throw error
  return data as TeamInvitation[]
}

export async function listTeamDatasets(teamId: string): Promise<TeamDataset[]> {
  const { data, error } = await db().from("team_datasets")
    .select("id,team_id,source_dataset_id,type,name,description,contributed_by,approved_by,version,created_at,updated_at")
    .eq("team_id", teamId).order("updated_at", { ascending: false })
  if (error) throw error
  return data as TeamDataset[]
}

export async function getTeamDataset(id: string): Promise<TeamDataset | undefined> {
  const { data, error } = await db().from("team_datasets").select("*").eq("id", id).maybeSingle()
  if (error) throw error
  return (data ?? undefined) as TeamDataset | undefined
}

export async function listTeamSubmissions(teamId: string, status?: TeamSubmission["status"]): Promise<TeamSubmission[]> {
  let q = db().from("team_submissions").select("*").eq("team_id", teamId)
  if (status) q = q.eq("status", status)
  const { data, error } = await q.order("created_at", { ascending: false })
  if (error) throw error
  return data as TeamSubmission[]
}

export async function listSubmissionItems(submissionId: string): Promise<{ dataset_id: string; is_root: boolean; type: DatasetType; name: string }[]> {
  const { data, error } = await db().from("team_submission_items")
    .select("dataset_id,is_root,type,name").eq("submission_id", submissionId)
  if (error) throw error
  return data as { dataset_id: string; is_root: boolean; type: DatasetType; name: string }[]
}

export async function listTeamActivity(teamId: string, limit = 100): Promise<TeamActivity[]> {
  const { data, error } = await db().from("team_activity").select("*")
    .eq("team_id", teamId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit)
  if (error) throw error
  return data as TeamActivity[]
}

// ---- Writes (all go through checked database functions) ----

async function rpc<T = void>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(fn, args)
  if (error) throw error
  return data as T
}

export const createTeam = (name: string, description: string) =>
  rpc<Team>("create_team", { p_name: name, p_description: description })
export const updateTeam = (teamId: string, name: string, description: string) =>
  rpc<Team>("update_team", { p_team_id: teamId, p_name: name, p_description: description })
export const deleteTeam = (teamId: string) => rpc("delete_team", { p_team_id: teamId })
export const inviteToTeam = (teamId: string, email: string, role: "admin" | "member") =>
  rpc<TeamInvitation>("invite_to_team", { p_team_id: teamId, p_email: email, p_role: role })
export const cancelInvitation = (id: string) => rpc("cancel_invitation", { p_invitation_id: id })
export const respondToInvitation = (id: string, accept: boolean) =>
  rpc("respond_to_invitation", { p_invitation_id: id, p_accept: accept })
export const setMemberRole = (teamId: string, userId: string, role: "admin" | "member") =>
  rpc("set_member_role", { p_team_id: teamId, p_user_id: userId, p_role: role })
export const transferOwnership = (teamId: string, userId: string) =>
  rpc("transfer_team_ownership", { p_team_id: teamId, p_user_id: userId })
export const removeTeamMember = (teamId: string, userId: string) =>
  rpc("remove_team_member", { p_team_id: teamId, p_user_id: userId })
export const submitDatasetToTeam = (teamId: string, datasetId: string, note: string) =>
  rpc<TeamSubmission>("submit_dataset_to_team", { p_team_id: teamId, p_dataset_id: datasetId, p_note: note })
export const withdrawSubmission = (id: string) => rpc("withdraw_submission", { p_submission_id: id })
export const reviewSubmission = (id: string, approve: boolean, note: string) =>
  rpc("review_submission", { p_submission_id: id, p_approve: approve, p_note: note })
export const removeTeamDataset = (id: string) => rpc("remove_team_dataset", { p_team_dataset_id: id })

// ---- Helpers ----

export function teamErrorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string") {
    if ("code" in err && err.code === "42P01") return "Team features are not set up in this database yet (migration 202612180002 is missing)."
    return err.message
  }
  return "Something went wrong."
}

export function formatWhen(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const s = Math.round((now.getTime() - d.getTime()) / 1000)
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
}

/** Short display name for an email: "kezia@fitnyc.edu" → "kezia". */
export function shortName(email: string | null | undefined): string {
  return email ? email.split("@")[0] : "Someone"
}

export type ActivityCategory = "team" | "member" | "invitation" | "submission" | "data"
export function activityCategory(action: string): ActivityCategory {
  return (action.split(".")[0] as ActivityCategory) ?? "team"
}
