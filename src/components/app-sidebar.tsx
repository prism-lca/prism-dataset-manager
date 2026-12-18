import { Link, useLocation } from "react-router-dom"
import {
  Boxes,
  Component,
  Contact,
  Database,
  Download,
  FileStack,
  LogOut,
  Ruler,
  Upload,
  User,
  Users,
  Workflow,
} from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { DATASET_TYPES, type DatasetType } from "@/lib/datasets"
import { supabase } from "@/lib/supabase"
import { useSessionStore } from "@/state/session"
import { useTeamsStore } from "@/state/teams"

const ICONS: Record<DatasetType, React.ComponentType<{ className?: string }>> = {
  model: Workflow,
  process: Component,
  flow: FileStack,
  flow_property: Ruler,
  unit_group: Boxes,
  source: Database,
  contact: Contact,
}

const ACTIVE_CLASS =
  "data-active:bg-neutral-200 data-active:text-neutral-900 dark:data-active:bg-neutral-700 dark:data-active:text-neutral-50"

export function AppSidebar() {
  const location = useLocation()
  const activeType = location.pathname.match(/^\/open-data\/([^/]+)/)?.[1]
  const session = useSessionStore((s) => s.session)
  const { teams, invitationCount } = useTeamsStore()
  const teamMatch = location.pathname.match(/^\/teams\/([^/]+)/)?.[1]

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-1.5">
          <Database className="size-5 shrink-0" />
          <span className="font-semibold group-data-[collapsible=icon]:hidden">
            PRISM LCA
          </span>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Open Data</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {DATASET_TYPES.map(({ type, label }) => {
                const Icon = ICONS[type]
                return (
                  <SidebarMenuItem key={type}>
                    <SidebarMenuButton
                      asChild
                      tooltip={label}
                      isActive={activeType === type}
                      className={ACTIVE_CLASS}
                    >
                      <Link to={`/open-data/${type}`}>
                        <Icon className="size-4" />
                        <span>{label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Tools</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="Import"
                  isActive={location.pathname === "/import"}
                  className={ACTIVE_CLASS}
                >
                  <Link to="/import">
                    <Upload className="size-4" />
                    <span>Import</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="Export"
                  isActive={location.pathname === "/export"}
                  className={ACTIVE_CLASS}
                >
                  <Link to="/export">
                    <Download className="size-4" />
                    <span>Export</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Teams</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="My Teams"
                  isActive={location.pathname === "/teams"}
                  className={ACTIVE_CLASS}
                >
                  <Link to="/teams">
                    <Users className="size-4" />
                    <span>My Teams</span>
                    {invitationCount > 0 && (
                      <span className="ml-auto rounded-full bg-amber-500 px-1.5 text-[10px] font-semibold text-white">
                        {invitationCount}
                      </span>
                    )}
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {teams.map((t) => (
                <SidebarMenuItem key={t.id} className="group-data-[collapsible=icon]:hidden">
                  <SidebarMenuButton
                    asChild
                    tooltip={t.name}
                    isActive={teamMatch === t.id}
                    className={`${ACTIVE_CLASS} pl-8`}
                  >
                    <Link to={`/teams/${t.id}`}>
                      <span className="truncate">{t.name}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            {session ? (
              <SidebarMenuButton
                tooltip={session.user.email}
                onClick={() => supabase?.auth.signOut()}
              >
                <LogOut className="size-4" />
                <span className="truncate">{session.user.email}</span>
              </SidebarMenuButton>
            ) : (
              <SidebarMenuButton asChild tooltip="Sign in">
                <Link to="/sign-in">
                  <User className="size-4" />
                  <span>Sign in</span>
                </Link>
              </SidebarMenuButton>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
