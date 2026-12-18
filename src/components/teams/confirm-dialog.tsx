import { useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ErrorText } from "@/components/teams/team-ui"
import { teamErrorMessage } from "@/lib/teams"

export interface ConfirmOptions {
  title: string
  description?: ReactNode
  /** Extra content, e.g. a warning list. */
  body?: ReactNode
  confirmLabel: string
  destructive?: boolean
  /** Ask for text: a reason (textarea) or typing a name to confirm. */
  input?: { label: string; placeholder?: string; required?: boolean; mustEqual?: string; multiline?: boolean; help?: string }
  onConfirm: (value: string) => Promise<unknown> | unknown
}

/** One reusable confirmation dialog instead of window.confirm/prompt. */
export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null)
  const [value, setValue] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ask = (o: ConfirmOptions) => { setOpts(o); setValue(""); setError(null) }
  const blocked = !!opts?.input && ((opts.input.required && !value.trim()) || (opts.input.mustEqual !== undefined && value.trim() !== opts.input.mustEqual))

  async function confirm() {
    if (!opts || blocked) return
    setBusy(true); setError(null)
    try { await opts.onConfirm(value.trim()); setOpts(null) } catch (e) { setError(teamErrorMessage(e)) } finally { setBusy(false) }
  }

  const dialog = <Dialog open={!!opts} onOpenChange={o => { if (!o) setOpts(null) }}>
    <DialogContent>
      {opts && <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); void confirm() }}>
        <DialogHeader>
          <DialogTitle>{opts.title}</DialogTitle>
          {opts.description && <DialogDescription>{opts.description}</DialogDescription>}
        </DialogHeader>
        {opts.body}
        {opts.input && <div className="flex flex-col gap-2">
          <Label htmlFor="confirm-input">{opts.input.label}</Label>
          {opts.input.multiline
            ? <Textarea id="confirm-input" rows={3} value={value} placeholder={opts.input.placeholder} onChange={e => setValue(e.target.value)} autoFocus />
            : <Input id="confirm-input" value={value} placeholder={opts.input.placeholder} onChange={e => setValue(e.target.value)} autoFocus />}
          {opts.input.help && <p className="text-xs text-muted-foreground">{opts.input.help}</p>}
        </div>}
        <ErrorText error={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpts(null)}>Cancel</Button>
          <Button type="submit" variant={opts.destructive ? "destructive" : "default"} disabled={busy || blocked}>{busy ? "Working…" : opts.confirmLabel}</Button>
        </DialogFooter>
      </form>}
    </DialogContent>
  </Dialog>

  return { ask, dialog }
}
