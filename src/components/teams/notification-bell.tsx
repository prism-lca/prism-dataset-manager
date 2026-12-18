import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Bell } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatWhen } from "@/lib/teams"
import { cn } from "@/lib/utils"
import { useNotificationsStore } from "@/state/notifications"
import { useSessionStore } from "@/state/session"
import { useTeamsStore } from "@/state/teams"

export function NotificationBell() {
  const session = useSessionStore(s => s.session)
  const { items, unread, markRead, reload } = useNotificationsStore()
  const reloadTeams = useTeamsStore(s => s.reload)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", close)
    document.addEventListener("keydown", close)
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close) }
  }, [open])

  if (!session) return null

  return <div ref={ref} className="relative ml-auto">
    <Button variant="outline" size="sm" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open}
      onClick={() => { setOpen(o => !o); if (!open) void reload() }}>
      <Bell /> <span className="hidden sm:inline">Notifications</span>
      {unread > 0 && <span className="absolute -top-1.5 -right-1.5 rounded-full bg-red-600 px-1.5 text-[10px] font-semibold text-white">{unread}</span>}
    </Button>
    {open && <div role="dialog" aria-label="Notifications" className="absolute right-0 z-50 mt-2 w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border bg-background shadow-xl">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <span className="font-medium">Notifications</span>
        {unread > 0 && <Button size="xs" variant="ghost" onClick={() => markRead()}>Mark all as read</Button>}
      </div>
      {items.length === 0
        ? <p className="px-4 py-6 text-sm text-muted-foreground">You're all caught up.</p>
        : <ul className="max-h-96 overflow-auto">
          {items.map(n => <li key={n.id}>
            <button type="button" className={cn("flex w-full gap-3 border-b px-4 py-3 text-left text-sm hover:bg-muted/60", !n.read_at && "bg-blue-50/70 dark:bg-blue-950/30")}
              onClick={async () => {
                setOpen(false)
                if (!n.read_at) await markRead([n.id])
                await reloadTeams()
                if (n.link) navigate(n.link)
              }}>
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-blue-600")} />
              <span className="flex-1"><span className="block">{n.message}</span>
                <span className="text-xs text-muted-foreground">{formatWhen(n.created_at)}</span></span>
            </button>
          </li>)}
        </ul>}
    </div>}
  </div>
}
