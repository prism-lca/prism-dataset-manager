import { create } from "zustand"
import { listNotifications, markNotificationsRead, type AppNotification } from "@/lib/teams"
import { supabase } from "@/lib/supabase"
import { useSessionStore } from "@/state/session"

interface NotificationsState {
  items: AppNotification[]
  unread: number
  reload: () => Promise<void>
  markRead: (ids?: number[]) => Promise<void>
}

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  items: [],
  unread: 0,
  reload: async () => {
    if (!supabase || !useSessionStore.getState().session) { set({ items: [], unread: 0 }); return }
    try {
      const items = await listNotifications()
      set({ items, unread: items.filter(n => !n.read_at).length })
    } catch {
      set({ items: [], unread: 0 }) // migration not applied yet
    }
  },
  markRead: async (ids) => {
    await markNotificationsRead(ids)
    const now = new Date().toISOString()
    const items = get().items.map(n => (!ids || ids.includes(n.id)) && !n.read_at ? { ...n, read_at: now } : n)
    set({ items, unread: items.filter(n => !n.read_at).length })
  },
}))

// Load on sign-in, then refresh every minute and when the tab regains focus.
let lastUser: string | undefined | null = null
useSessionStore.subscribe((state) => {
  const user = state.session?.user.id
  if (user === lastUser) return
  lastUser = user
  void useNotificationsStore.getState().reload()
})
if (typeof window !== "undefined") {
  window.setInterval(() => { if (document.visibilityState === "visible") void useNotificationsStore.getState().reload() }, 60_000)
  window.addEventListener("focus", () => void useNotificationsStore.getState().reload())
}
