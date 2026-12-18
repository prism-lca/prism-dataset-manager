import { create } from "zustand"
import { listMyInvitations, listMyRoles, listMyTeams, syncMyMemberEmail, type Team, type TeamRole } from "@/lib/teams"
import { supabase } from "@/lib/supabase"
import { useSessionStore } from "@/state/session"

interface TeamsState {
  teams: Team[]
  /** The viewer's role per team ID. */
  roles: Record<string, TeamRole>
  invitationCount: number
  loaded: boolean
  reload: () => Promise<void>
}

export const useTeamsStore = create<TeamsState>((set) => ({
  teams: [],
  roles: {},
  invitationCount: 0,
  loaded: false,
  reload: async () => {
    const user = useSessionStore.getState().session?.user
    if (!supabase || !user) {
      set({ teams: [], roles: {}, invitationCount: 0, loaded: true })
      return
    }
    try {
      // Keep member lists in step with a confirmed email change (cheap no-op otherwise).
      await syncMyMemberEmail().catch(() => undefined)
      const [teams, roles, invites] = await Promise.all([
        listMyTeams(), listMyRoles(user.id), user.email ? listMyInvitations(user.email) : Promise.resolve([]),
      ])
      // Invitees can read invited teams; only list teams the viewer belongs to.
      set({ teams: teams.filter(t => roles[t.id]), roles, invitationCount: invites.length, loaded: true })
    } catch {
      // Before the team migration is applied the tables are absent.
      set({ teams: [], roles: {}, invitationCount: 0, loaded: true })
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
