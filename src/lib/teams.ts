import { supabase } from '@/lib/supabase'

function db() {
  if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  return supabase
}

export interface Team { id: string; name: string; created_by: string; created_at: string }
export interface TeamMember { team_id: string; user_id: string; role: 'admin' | 'member'; email: string | null; added_at: string }

export async function listMyTeams(): Promise<Team[]> {
  const { data, error } = await db().from('teams').select('*').order('name')
  if (error) throw error
  return data as Team[]
}

export async function listTeamMembers(teamId: string): Promise<TeamMember[]> {
  const { data, error } = await db().from('team_members').select('*').eq('team_id', teamId).order('added_at')
  if (error) throw error
  return data as TeamMember[]
}

/** Members of every team the viewer belongs to, keyed by user ID (for names in timelines). */
export async function listKnownMembers(): Promise<Map<string, TeamMember>> {
  const { data, error } = await db().from('team_members').select('*')
  if (error) throw error
  return new Map((data as TeamMember[]).map(m => [m.user_id, m]))
}

export async function createTeam(name: string): Promise<Team> {
  const { data, error } = await db().rpc('create_team', { p_name: name })
  if (error) throw error
  return data as Team
}

export async function addTeamMember(teamId: string, email: string): Promise<void> {
  const { error } = await db().rpc('add_team_member', { p_team_id: teamId, p_email: email })
  if (error) throw error
}

export async function removeTeamMember(teamId: string, userId: string): Promise<void> {
  const { error } = await db().rpc('remove_team_member', { p_team_id: teamId, p_user_id: userId })
  if (error) throw error
}

export async function setTeamMemberRole(teamId: string, userId: string, role: 'admin' | 'member'): Promise<void> {
  const { error } = await db().rpc('set_team_member_role', { p_team_id: teamId, p_user_id: userId, p_role: role })
  if (error) throw error
}

/** The viewer's role in each of their teams. */
export async function listMyRoles(userId: string): Promise<Record<string, 'admin' | 'member'>> {
  const { data, error } = await db().from('team_members').select('team_id, role').eq('user_id', userId)
  if (error) throw error
  return Object.fromEntries((data as { team_id: string; role: 'admin' | 'member' }[]).map(r => [r.team_id, r.role]))
}

export async function moveDatasetsToTeam(ids: string[], teamId: string): Promise<number> {
  const { data, error } = await db().rpc('move_datasets_to_team', { p_dataset_ids: ids, p_team_id: teamId })
  if (error?.code === '23503') {
    throw new Error('A dataset in the move references private data that is not moving with it. Move its private dependencies too.')
  }
  if (error) throw error
  return data as number
}
