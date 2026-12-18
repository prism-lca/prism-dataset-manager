import { useEffect, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ErrorText } from "@/components/teams/team-ui"
import { requestEmailChange, teamErrorMessage, updateMyProfile, type Profile } from "@/lib/teams"
import { useSessionStore } from "@/state/session"

/** Lets a member edit their own first name, last name and email. */
export function EditProfileDialog({ open, onOpenChange, profile, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; profile?: Profile; onSaved: (message: string) => Promise<void> | void
}) {
  const currentEmail = useSessionStore(s => s.session?.user.email) ?? ""
  const [first, setFirst] = useState("")
  const [last, setLast] = useState("")
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (open) { setFirst(profile?.first_name ?? ""); setLast(profile?.last_name ?? ""); setEmail(currentEmail); setError(null) }
  }, [open, profile, currentEmail])

  const emailChanged = email.trim().toLowerCase() !== currentEmail.toLowerCase()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!first.trim() || !last.trim()) return setError("Enter both a first and a last name.")
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError("Enter a valid email address.")
    setBusy(true); setError(null)
    try {
      await updateMyProfile(first, last)
      if (emailChanged) await requestEmailChange(email)
      onOpenChange(false)
      await onSaved(emailChanged
        ? `Name saved. We sent a confirmation link to ${email.trim().toLowerCase()}; your email changes after you click it.`
        : "Profile saved.")
    } catch (err) { setError(teamErrorMessage(err)) } finally { setBusy(false) }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Edit your profile</DialogTitle>
          <DialogDescription>Your name and email are shown to people in your teams.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="profile-first">First name</Label>
            <Input id="profile-first" value={first} onChange={e => setFirst(e.target.value)} maxLength={100} autoComplete="given-name" autoFocus required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="profile-last">Last name</Label>
            <Input id="profile-last" value={last} onChange={e => setLast(e.target.value)} maxLength={100} autoComplete="family-name" required />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="profile-email">Email</Label>
          <Input id="profile-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required />
          <p className="text-xs text-muted-foreground">
            {emailChanged ? "You'll get a confirmation link at the new address. You keep signing in with your current email until you confirm."
              : "This is the email you sign in with and receive team invitations at."}
          </p>
        </div>
        <ErrorText error={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
