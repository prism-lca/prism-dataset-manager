import { create } from 'zustand'
import { listMyRoles, listMyTeams, type Team } from '@/lib/teams'
import { supabase } from '@/lib/supabase'
import { useSessionStore } from '@/state/session'

interface TeamsState {
  teams: Team[]
  /** The viewer's role per team ID. */
  roles: Record<string, 'admin' | 'member'>
  loaded: boolean
  reload: () => Promise<void>
}

export const useTeamsStore = create<TeamsState>((set) => ({
  teams: [],
  roles: {},
  loaded: false,
  reload: async () => {
    const userId = useSessionStore.getState().session?.user.id
    if (!supabase || !userId) {
      set({ teams: [], roles: {}, loaded: true })
      return
    }
    try {
      const [teams, roles] = await Promise.all([listMyTeams(), listMyRoles(userId)])
      set({ teams, roles, loaded: true })
    } catch {
      // Before the team review migration is applied the table is absent.
      set({ teams: [], roles: {}, loaded: true })
    }
  },
}))

let lastUser: string | undefined | null = null
useSessionStore.subscribe((state) => {
  const user = state.session?.user.id
  if (user === lastUser) return
  lastUser = user
  void useTeamsStore.getState().reload()
})

export function teamName(teams: Team[], id: string | null | undefined): string | undefined {
  return id ? teams.find(t => t.id === id)?.name : undefined
}
