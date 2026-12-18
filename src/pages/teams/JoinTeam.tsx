import { useEffect, useState } from "react"
import { Link, Navigate, useNavigate, useParams } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ErrorText } from "@/components/teams/team-ui"
import { ROLE_LABELS, joinTeamWithLink, previewInviteLink, teamErrorMessage, type InvitePreview } from "@/lib/teams"
import { useSessionStore } from "@/state/session"
import { useTeamsStore } from "@/state/teams"

/** Landing page for invite links: /join/:code */
export function JoinTeam() {
  const { code = "" } = useParams<{ code: string }>()
  const session = useSessionStore(s => s.session)
  const initialized = useSessionStore(s => s.initialized)
  const reload = useTeamsStore(s => s.reload)
  const navigate = useNavigate()
  const [preview, setPreview] = useState<InvitePreview | null>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (session) previewInviteLink(code).then(p => setPreview(p ?? null)).catch(e => setError(teamErrorMessage(e)))
  }, [code, session])

  if (initialized && !session) return <Navigate to={`/sign-in?next=/join/${encodeURIComponent(code)}`} replace />

  async function join() {
    setBusy(true); setError(null)
    try { const id = await joinTeamWithLink(code); await reload(); navigate(`/teams/${id}`) }
    catch (e) { setError(teamErrorMessage(e)) } finally { setBusy(false) }
  }

  return <Card className="mx-auto max-w-md">
    <CardHeader><CardTitle>Join a team</CardTitle></CardHeader>
    <CardContent className="flex flex-col gap-3 text-sm">
      {preview === undefined && !error && <p className="text-muted-foreground">Checking the link…</p>}
      {preview === null && <p>This invite link is invalid or has expired. Ask a team Owner or Admin for a new one.</p>}
      {preview && <>
        <div><div className="text-lg font-semibold">{preview.name}</div>
          {preview.description && <p className="text-muted-foreground">{preview.description}</p>}</div>
        <p className="text-muted-foreground">{preview.member_count} member{preview.member_count === 1 ? "" : "s"} · you'll join as <b>{ROLE_LABELS[preview.role]}</b></p>
        {preview.already_member
          ? <Button asChild><Link to={`/teams/${preview.team_id}`}>You're already a member. Open team</Link></Button>
          : <div className="flex gap-2"><Button onClick={join} disabled={busy}>{busy ? "Joining…" : "Join team"}</Button>
            <Button asChild variant="outline"><Link to="/teams">Not now</Link></Button></div>}
      </>}
      <ErrorText error={error} />
    </CardContent>
  </Card>
}
