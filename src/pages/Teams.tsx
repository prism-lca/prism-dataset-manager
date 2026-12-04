import { useEffect, useState, type FormEvent } from "react"
import { Link, Navigate, useNavigate } from "react-router-dom"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { createTeam, listTeams, type Team } from "@/lib/teams"
import { useSessionStore } from "@/state/session"

export function Teams() {
  const session = useSessionStore((s) => s.session)
  const initialized = useSessionStore((s) => s.initialized)
  const navigate = useNavigate()
  const [teams, setTeams] = useState<Team[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (!session) return
    listTeams().then(setTeams).catch((e: Error) => setError(e.message))
  }, [session])

  if (initialized && !session) return <Navigate to="/sign-in" replace />

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setCreating(true)
    setError(null)
    try {
      const team = await createTeam(name, description)
      navigate(`/teams/${team.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the team.")
      setCreating(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>My teams</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-muted-foreground text-sm">
            A team shares one baseline of datasets. Members propose additions and edits;
            the team owner approves them, and every approved version is kept so it can be restored.
          </p>
          {error && <p className="text-destructive text-sm" role="alert">{error}</p>}
          {teams === null && !error && <p className="text-muted-foreground text-sm">Loading...</p>}
          {teams?.length === 0 && <p className="text-muted-foreground text-sm">You aren't in any teams yet.</p>}
          <ul className="flex flex-col divide-y">
            {teams?.map((team) => (
              <li key={team.id} className="py-2">
                <Link to={`/teams/${team.id}`} className="text-primary font-medium hover:underline">
                  {team.name}
                </Link>
                {team.owner_id === session?.user.id && (
                  <span className="text-muted-foreground ml-2 text-xs">Owner</span>
                )}
                {team.description && <p className="text-muted-foreground text-sm">{team.description}</p>}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Create a team</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="team-name">Name</Label>
              <Input id="team-name" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="team-description">Description</Label>
              <Textarea id="team-description" maxLength={2000} value={description}
                onChange={(e) => setDescription(e.target.value)} />
            </div>
            <Button type="submit" disabled={creating || !name.trim()} className="self-start">
              <Plus className="size-4" />
              {creating ? "Creating..." : "Create team"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
