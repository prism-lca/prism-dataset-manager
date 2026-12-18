/**
 * Decides where a dataset form saves to.
 *
 * - Personal datasets save directly, as before.
 * - Team datasets are never written directly: saving proposes the change in a
 *   submission (new or one of your open ones) for teammates to review.
 * - With ?submission=<id>, the form edits that submission's proposed version.
 * - With ?team=<id> on a new dataset, the new dataset is proposed to that team.
 */
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createDataset, getDataset, updateDataset, type Dataset, type DatasetType, type NewDataset } from '@/lib/datasets'
import { latestVersion } from '@/lib/versions'
import { getChange, getSubmission, listSubmissions, proposeChange, type Submission, type SubmissionChange } from '@/lib/submissions'
import { selectClass } from '@/lib/utils'
import { PreSaveChecks } from './pre-save-checks'
import { useSessionStore } from '@/state/session'
import { teamName, useTeamsStore } from '@/state/teams'

interface Loaded {
  dataset: Dataset
  /** Version the edit starts from, when editing main. */
  baseVersionId: string | null
  /** The proposed change being edited, when ?submission= is set. */
  change: SubmissionChange | null
  submission: Submission | null
}

export function useSaveTarget(type: DatasetType) {
  const [search] = useSearchParams()
  const submissionParam = search.get('submission')
  const teamParam = search.get('team')
  const teams = useTeamsStore(s => s.teams)
  const userId = useSessionStore(s => s.session?.user.id)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [destination, setDestination] = useState<string>(teamParam ?? 'personal')
  const [submissionChoice, setSubmissionChoice] = useState<string>(submissionParam ?? 'new')
  const [newTitle, setNewTitle] = useState('')
  const [openSubmissions, setOpenSubmissions] = useState<Submission[]>([])
  const [paramSubmission, setParamSubmission] = useState<Submission | null>(null)

  const loadForEdit = useCallback(async (id: string): Promise<Dataset | undefined> => {
    if (submissionParam) {
      const [submission, change] = await Promise.all([getSubmission(submissionParam), getChange(submissionParam, id)])
      if (submission && change && change.action !== 'delete') {
        const main = change.action === 'update' ? await getDataset(id) : undefined
        const dataset: Dataset = {
          ...(main ?? {
            id, type, created_by: submission.created_by, visibility: 'private', import_batch_id: null,
            created_at: change.updated_at, updated_at: change.updated_at, schema_version: 1,
            source_id: null, source_version: null,
          }),
          team_id: submission.team_id,
          name: change.name ?? '', description: change.description, payload: change.payload ?? {},
        }
        setLoaded({ dataset, baseVersionId: change.base_version_id, change, submission })
        return dataset
      }
    }
    const dataset = await getDataset(id)
    if (dataset) {
      const base = dataset.team_id ? (await latestVersion(id))?.id ?? null : null
      setLoaded({ dataset, baseVersionId: base, change: null, submission: null })
    }
    return dataset
  }, [submissionParam, type])

  const editingChange = loaded?.change ?? null
  const teamId = editingChange ? loaded!.submission!.team_id
    : loaded ? loaded.dataset.team_id
    : submissionParam ? paramSubmission?.team_id ?? null
    : destination !== 'personal' ? destination : null

  useEffect(() => {
    if (!submissionParam) return
    getSubmission(submissionParam).then(s => setParamSubmission(s ?? null)).catch(() => setParamSubmission(null))
  }, [submissionParam])

  useEffect(() => {
    if (!teamId || !userId || submissionParam) return
    listSubmissions({ status: ['draft', 'open'], teamId, mine: true }).then(setOpenSubmissions).catch(() => setOpenSubmissions([]))
  }, [teamId, userId, submissionParam])

  /** Saves and returns the route to show next. */
  async function save(id: string | undefined, input: NewDataset, expectedUpdatedAt?: string): Promise<string> {
    if (!teamId) {
      const dataset = id ? await updateDataset(id, input, expectedUpdatedAt) : await createDataset(input)
      return `/open-data/${type}/${dataset.id}`
    }
    const action = editingChange ? editingChange.action : id ? 'update' : 'create'
    const chosen = submissionParam ?? (submissionChoice === 'new' ? undefined : submissionChoice)
    const submissionId = await proposeChange({
      teamId, submissionId: chosen, newTitle,
      datasetId: id ?? crypto.randomUUID(), type, action,
      baseVersionId: action === 'create' ? null : loaded?.baseVersionId ?? null,
      name: input.name, description: input.description, payload: input.payload,
    })
    return `/submissions/${submissionId}`
  }

  function renderSaveTarget(value: unknown) {
    return <>
      <PreSaveChecks type={type} value={value} />
      {renderDestination()}
    </>
  }

  function renderDestination() {
    if (!userId) return null
    const isNew = !loaded
    const team = teamName(teams, teamId)
    if (submissionParam) {
      return <p className="rounded-lg border bg-muted/30 p-3 text-sm">
        Saving updates the proposed {editingChange?.action === 'create' || isNew ? 'new dataset' : 'change'} in{' '}
        <Link className="underline" to={`/submissions/${submissionParam}`}>{paramSubmission?.title ?? loaded?.submission?.title ?? 'this submission'}</Link>.
        Team data is not changed until the submission is submitted, reviewed and merged.
      </p>
    }
    if (isNew && !teams.length) return null
    return <div className="flex flex-col gap-3 rounded-lg border p-4">
      {isNew && teams.length > 0 && <div className="flex flex-col gap-2">
        <Label htmlFor="save-destination">Save to</Label>
        <select id="save-destination" className={selectClass} value={destination} onChange={e => setDestination(e.target.value)}>
          <option value="personal">My datasets (save directly)</option>
          {teams.map(t => <option key={t.id} value={t.id}>Team: {t.name} (propose for review)</option>)}
        </select>
      </div>}
      {teamId ? <>
        <p className="text-sm text-muted-foreground">
          {isNew ? 'This dataset' : 'This dataset belongs to'} {team ? <>team <strong>{team}</strong></> : 'a team'}
          {isNew ? ' will be proposed for review.' : '. Saving proposes your edit for review instead of changing team data.'}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="save-submission">Submission</Label>
            <select id="save-submission" className={selectClass} value={submissionChoice} onChange={e => setSubmissionChoice(e.target.value)}>
              <option value="new">Start a new draft submission</option>
              {openSubmissions.map(s => <option key={s.id} value={s.id}>Add to: {s.title}{s.status === 'draft' ? ' (draft)' : ''}</option>)}
            </select>
          </div>
          {submissionChoice === 'new' && <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="save-title">Submission title</Label>
            <Input id="save-title" placeholder="Describe the change" value={newTitle} onChange={e => setNewTitle(e.target.value)} />
          </div>}
        </div>
      </> : isNew ? null : <p className="text-sm text-muted-foreground">This is your personal dataset; saving changes it directly and records a new version.</p>}
    </div>
  }

  return { loadForEdit, save, renderSaveTarget }
}

