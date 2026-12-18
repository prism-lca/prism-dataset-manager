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
  approvals_required: number
  members_can_review: boolean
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
  tags: string[]
  claimed_by: string | null
  claimed_at: string | null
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
  tags: string[]
  submitted_by: string
  status: "pending" | "approved" | "rejected" | "withdrawn"
  reviewed_by: string | null
  review_note: string
  created_at: string
  reviewed_at: string | null
}
export interface SubmissionApproval { submission_id: string; user_id: string; created_at: string }
export interface InviteLink { team_id: string; code: string; role: "admin" | "member"; expires_at: string; active: boolean; created_at: string }
export interface InvitePreview { team_id: string; name: string; description: string; member_count: number; role: "admin" | "member"; already_member: boolean }
export interface AppNotification { id: number; user_id: string; team_id: string | null; kind: string; message: string; link: string | null; read_at: string | null; created_at: string }
export interface Profile { user_id: string; first_name: string; last_name: string; updated_at: string }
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

const isManager = (r?: TeamRole) => r === "owner" || r === "admin"

export const can = {
  editTeam: (r?: TeamRole) => r === "owner",
  deleteTeam: (r?: TeamRole) => r === "owner",
  changeRoles: (r?: TeamRole) => r === "owner",
  setRules: (r?: TeamRole) => r === "owner",
  invite: isManager,
  manageLink: isManager,
  inviteAdmins: (r?: TeamRole) => r === "owner",
  review: (r: TeamRole | undefined, team?: Pick<Team, "members_can_review">) =>
    isManager(r) || (r === "member" && !!team?.members_can_review),
  removeData: isManager,
  forceRelease: isManager,
  editTags: (r: TeamRole | undefined, contributedBy: string | null, userId: string) => isManager(r) || contributedBy === userId,
  removeMember: (r: TeamRole | undefined, target: TeamRole) =>
    target !== "owner" && (r === "owner" || (r === "admin" && target === "member")),
}

export function permissionRows(team: Pick<Team, "members_can_review">): { action: string; roles: TeamRole[] }[] {
  return [
    { action: "View team, members, data and activity", roles: ["owner", "admin", "member"] },
    { action: "Copy team data to My Data, export team data", roles: ["owner", "admin", "member"] },
    { action: "Submit a dataset for review, claim a dataset for editing", roles: ["owner", "admin", "member"] },
    { action: "Leave the team", roles: ["admin", "member"] },
    { action: "Approve or reject submissions", roles: team.members_can_review ? ["owner", "admin", "member"] : ["owner", "admin"] },
    { action: "Invite by email, manage the invite link", roles: ["owner", "admin"] },
    { action: "Remove Members, remove shared datasets, release stale claims", roles: ["owner", "admin"] },
    { action: "Invite Admins, change roles, remove Admins", roles: ["owner"] },
    { action: "Edit team profile and review rules", roles: ["owner"] },
    { action: "Transfer ownership or delete the team", roles: ["owner"] },
  ]
}
/** Kept for callers/tests that use the default rules. */
export const PERMISSIONS = permissionRows({ members_can_review: false })

export const ROLE_INFO: Record<TeamRole, { title: string; text: string }> = {
  owner: { title: "Full control", text: "Edits the team and its rules, changes roles, transfers ownership and can delete the team. There is exactly one Owner." },
  admin: { title: "Helps run the team", text: "Invites people, manages the invite link, removes Members, reviews submissions and removes shared data." },
  member: { title: "Contributes", text: "Views everything, copies and exports team data, claims datasets and submits their own for review." },
}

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
    .select("id,team_id,source_dataset_id,type,name,description,contributed_by,approved_by,version,tags,claimed_by,claimed_at,created_at,updated_at")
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

export async function listTeamApprovals(teamId: string): Promise<SubmissionApproval[]> {
  const { data, error } = await db().from("team_submission_approvals")
    .select("submission_id,user_id,created_at,team_submissions!inner(team_id)").eq("team_submissions.team_id", teamId)
  if (error) throw error
  return (data as (SubmissionApproval & { team_submissions: unknown })[]).map(({ submission_id, user_id, created_at }) => ({ submission_id, user_id, created_at }))
}

export async function getInviteLink(teamId: string): Promise<InviteLink | undefined> {
  const { data, error } = await db().from("team_invite_links").select("*").eq("team_id", teamId).maybeSingle()
  if (error) throw error
  return (data ?? undefined) as InviteLink | undefined
}

export async function previewInviteLink(code: string): Promise<InvitePreview | undefined> {
  const { data, error } = await db().rpc("invite_link_preview", { p_code: code })
  if (error) throw error
  return (data as InvitePreview[])[0]
}

export async function listNotifications(limit = 30): Promise<AppNotification[]> {
  const { data, error } = await db().from("notifications").select("*").order("created_at", { ascending: false }).limit(limit)
  if (error) throw error
  return data as AppNotification[]
}

/** Extract the code from a pasted link or a bare code. */
export function inviteCodeFrom(input: string): string {
  return input.trim().split(/[/?#]/).filter(Boolean).pop()?.toUpperCase() ?? ""
}
export function inviteUrl(code: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/join/${code}`
}

export async function listProfiles(userIds: string[]): Promise<Record<string, Profile>> {
  if (!userIds.length) return {}
  const { data, error } = await db().from("profiles").select("*").in("user_id", userIds)
  if (error) throw error
  return Object.fromEntries((data as Profile[]).map(p => [p.user_id, p]))
}

/** "Kezia Suteja", or "" when no name is saved yet. */
export function fullName(p: Pick<Profile, "first_name" | "last_name"> | undefined): string {
  return p ? `${p.first_name} ${p.last_name}`.trim() : ""
}

/** Change the sign-in email. Supabase emails a confirmation link; the change applies after it is clicked. */
export async function requestEmailChange(email: string): Promise<void> {
  const { error } = await db().auth.updateUser({ email: email.trim().toLowerCase() })
  if (error) throw error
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
export const submitDatasetToTeam = (teamId: string, datasetId: string, note: string, tags: string[] = []) =>
  rpc<TeamSubmission>("submit_dataset_to_team", { p_team_id: teamId, p_dataset_id: datasetId, p_note: note, p_tags: tags })
export const withdrawSubmission = (id: string) => rpc("withdraw_submission", { p_submission_id: id })
export const reviewSubmission = (id: string, approve: boolean, note: string) =>
  rpc<"approved" | "approval_recorded" | "rejected">("review_submission", { p_submission_id: id, p_approve: approve, p_note: note })
export const removeTeamDataset = (id: string) => rpc("remove_team_dataset", { p_team_dataset_id: id })
export const setReviewRules = (teamId: string, approvals: number, membersCanReview: boolean) =>
  rpc("set_team_review_rules", { p_team_id: teamId, p_approvals: approvals, p_members_can_review: membersCanReview })
export const resendInvitation = (id: string) => rpc("resend_invitation", { p_invitation_id: id })
export const createInviteLink = (teamId: string, role: "admin" | "member", days: number) =>
  rpc<InviteLink>("create_invite_link", { p_team_id: teamId, p_role: role, p_days: days })
export const disableInviteLink = (teamId: string) => rpc("disable_invite_link", { p_team_id: teamId })
export const joinTeamWithLink = (code: string) => rpc<string>("join_team_with_link", { p_code: code })
export const claimTeamDataset = (id: string) => rpc("claim_team_dataset", { p_team_dataset_id: id })
export const releaseTeamDataset = (id: string) => rpc("release_team_dataset", { p_team_dataset_id: id })
export const setTeamDatasetTags = (id: string, tags: string[]) => rpc("set_team_dataset_tags", { p_team_dataset_id: id, p_tags: tags })
export const copyTeamDatasetToMine = (id: string) => rpc<string>("copy_team_dataset_to_mine", { p_team_dataset_id: id })
export const logTeamExport = (teamId: string, count: number, format: string) =>
  rpc("log_team_export", { p_team_id: teamId, p_count: count, p_format: format })
export const updateMyProfile = (firstName: string, lastName: string) =>
  rpc<Profile>("update_my_profile", { p_first_name: firstName, p_last_name: lastName })
export const syncMyMemberEmail = () => rpc("sync_my_member_email", {})
export const markNotificationsRead = (ids?: number[]) => rpc("mark_notifications_read", { p_ids: ids ?? null })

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

/** "Jacket, cotton ,, Jacket" → ["Jacket", "cotton"] */
export function parseTags(input: string): string[] {
  return [...new Set(input.split(",").map(t => t.trim()).filter(Boolean))]
}

/** Per-member contribution numbers from what the team can already read. */
export interface MemberStats { shared: number; submitted: number; reviewed: number; rejected: number; lastActive: string | null }
export function memberStats(
  userId: string, data: Pick<TeamDataset, "contributed_by">[], subs: Pick<TeamSubmission, "id" | "submitted_by" | "status" | "reviewed_by">[],
  approvals: Pick<SubmissionApproval, "submission_id" | "user_id">[], activity: Pick<TeamActivity, "actor_id" | "created_at">[],
): MemberStats {
  const mine = subs.filter(s => s.submitted_by === userId)
  const reviewedIds = new Set([
    ...approvals.filter(a => a.user_id === userId).map(a => a.submission_id),
    ...subs.filter(s => s.status === "rejected" && s.reviewed_by === userId).map(s => s.id),
  ])
  const last = activity.filter(a => a.actor_id === userId).map(a => a.created_at).sort().pop() ?? null
  return {
    shared: data.filter(d => d.contributed_by === userId).length,
    submitted: mine.length,
    reviewed: reviewedIds.size,
    rejected: mine.filter(s => s.status === "rejected").length,
    lastActive: last,
  }
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")
}

export function downloadFile(name: string, text: string, type: string) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 0)
}
