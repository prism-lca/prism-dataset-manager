import { useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { addTeamMember, createTeam, listTeamMembers, removeTeamMember, setTeamMemberRole, type Team, type TeamMember } from '@/lib/teams'
import { submissionErrorMessage } from '@/lib/submissions'
import { useSessionStore } from '@/state/session'
import { useTeamsStore } from '@/state/teams'

export function Teams() {
  const session = useSessionStore(s => s.session)
  const { teams, reload } = useTeamsStore()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  if (!session) return <Navigate to="/sign-in" replace />

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try { await createTeam(name); setName(''); await reload() } catch (err) { setError(submissionErrorMessage(err)) }
  }

  return <div className="mx-auto flex max-w-4xl flex-col gap-4">
    <Card>
      <CardHeader><CardTitle>Teams</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          A team shares datasets. Team datasets are changed only through submissions that a teammate reviews and approves.
          Each dataset's owner (whoever created it) or a team admin must sign off on changes to it. Admins oversee
          every team dataset, manage members and create tagged releases. Move your own datasets into a team from their detail page.
        </p>
        <form onSubmit={handleCreate} className="flex gap-2">
          <Input aria-label="New team name" placeholder="New team name" value={name} onChange={e => setName(e.target.value)} required />
          <Button type="submit" disabled={!name.trim()}>Create team</Button>
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
    {teams.map(t => <TeamCard key={t.id} team={t} userId={session.user.id} onChange={reload} />)}
  </div>
}

function TeamCard({ team, userId, onChange }: { team: Team; userId: string; onChange: () => Promise<void> }) {
  const [members, setMembers] = useState<TeamMember[]>([])
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => { listTeamMembers(team.id).then(setMembers).catch(e => setError(submissionErrorMessage(e))) }, [team.id, version])
  const isAdmin = members.some(m => m.user_id === userId && m.role === 'admin')

  async function act(action: () => Promise<void>) {
    setError(null)
    try { await action(); setVersion(v => v + 1) } catch (e) { setError(submissionErrorMessage(e)) }
  }

  return <Card>
    <CardHeader><CardTitle>{team.name}</CardTitle></CardHeader>
    <CardContent className="flex flex-col gap-3">
      <ul className="flex flex-col gap-1 text-sm">
        {members.map(m => <li key={m.user_id} className="flex items-center justify-between gap-2">
          <span>{m.email ?? m.user_id}{m.user_id === userId && ' (you)'} <span className="text-muted-foreground">· {m.role}</span></span>
          <span className="flex gap-1">
          {isAdmin && m.user_id !== userId && <Button size="xs" variant="ghost" onClick={() => act(async () => {
            await setTeamMemberRole(team.id, m.user_id, m.role === 'admin' ? 'member' : 'admin')
          })}>{m.role === 'admin' ? 'Make member' : 'Make admin'}</Button>}
          {(isAdmin || m.user_id === userId) && <Button size="xs" variant="ghost" onClick={() => act(async () => {
            if (!window.confirm(m.user_id === userId ? `Leave ${team.name}?` : `Remove ${m.email ?? 'this member'}?`)) return
            await removeTeamMember(team.id, m.user_id)
            if (m.user_id === userId) await onChange()
          })}>{m.user_id === userId ? 'Leave' : 'Remove'}</Button>}
          </span>
        </li>)}
      </ul>
      {isAdmin && <form className="flex gap-2" onSubmit={e => { e.preventDefault(); act(async () => { await addTeamMember(team.id, email); setEmail('') }) }}>
        <Input type="email" aria-label="Member email" placeholder="teammate@example.org" value={email} onChange={e => setEmail(e.target.value)} required />
        <Button type="submit" variant="outline" disabled={!email.trim()}>Add member</Button>
      </form>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </CardContent>
  </Card>
}
