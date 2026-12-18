import { useOutletContext } from "react-router-dom"
import type { Team, TeamRole } from "@/lib/teams"

export interface TeamContext {
  team: Team
  role: TeamRole
  userId: string
  email: string
  /** Re-read the team row and the viewer's teams/roles. */
  refresh: () => Promise<void>
}
export const useTeam = () => useOutletContext<TeamContext>()
