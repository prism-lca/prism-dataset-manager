import { useOutletContext } from "react-router-dom"
import type { Team, TeamRole } from "@/lib/teams"

export interface TeamContext {
  team: Team
  role: TeamRole
  userId: string
  email: string
  /** Submissions waiting that the viewer could review. */
  reviewCount: number
  /** Re-read the team row, the viewer's teams/roles and the tab badges. */
  refresh: () => Promise<void>
}
export const useTeam = () => useOutletContext<TeamContext>()
