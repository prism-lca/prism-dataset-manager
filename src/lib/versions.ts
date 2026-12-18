import { supabase } from '@/lib/supabase'
import type { Dataset } from '@/lib/datasets'

function db() {
  if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  return supabase
}

export type ChangeKind = 'baseline' | 'create' | 'import' | 'edit' | 'restore' | 'merge'

export interface DatasetVersion {
  id: string
  dataset_id: string
  version_no: number
  name: string
  description: string | null
  payload: Record<string, unknown>
  change_kind: ChangeKind
  restored_from: string | null
  submission_id: string | null
  changed_by: string | null
  created_at: string
}

export const CHANGE_KIND_LABELS: Record<ChangeKind, string> = {
  baseline: 'Recorded when history started',
  create: 'Created',
  import: 'Imported',
  edit: 'Edited',
  restore: 'Restored',
  merge: 'Merged from submission',
}

export async function listVersions(datasetId: string): Promise<DatasetVersion[]> {
  const { data, error } = await db().from('dataset_versions').select('*')
    .eq('dataset_id', datasetId).order('version_no', { ascending: false })
  if (error) throw error
  return data as DatasetVersion[]
}

export async function getVersion(id: string): Promise<DatasetVersion | undefined> {
  const { data, error } = await db().from('dataset_versions').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as DatasetVersion | null) ?? undefined
}

export async function latestVersion(datasetId: string): Promise<DatasetVersion | undefined> {
  const { data, error } = await db().from('dataset_versions').select('*')
    .eq('dataset_id', datasetId).order('version_no', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return (data as DatasetVersion | null) ?? undefined
}

export async function getVersionByNumber(datasetId: string, versionNo: number): Promise<DatasetVersion | undefined> {
  const { data, error } = await db().from('dataset_versions').select('*')
    .eq('dataset_id', datasetId).eq('version_no', versionNo).maybeSingle()
  if (error) throw error
  return (data as DatasetVersion | null) ?? undefined
}

/** The version a merged submission wrote for a dataset. */
export async function versionFromSubmission(datasetId: string, submissionId: string): Promise<DatasetVersion | undefined> {
  const { data, error } = await db().from('dataset_versions').select('*')
    .eq('dataset_id', datasetId).eq('submission_id', submissionId)
    .order('version_no', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return (data as DatasetVersion | null) ?? undefined
}

/** Restore a personal dataset. The old content becomes a new version. */
export async function restoreVersion(versionId: string, expectedUpdatedAt?: string): Promise<Dataset> {
  const { data, error } = await db().rpc('restore_dataset_version', {
    p_version_id: versionId, p_expected_updated_at: expectedUpdatedAt ?? null,
  })
  if (error?.code === '23503') {
    throw new Error('That version links to datasets that no longer exist or are not accessible, so it cannot be restored as-is.')
  }
  if (error) throw error
  return data as Dataset
}

/** The parts of a version that a reviewer compares. */
export function versionContent(v: Pick<DatasetVersion, 'name' | 'description' | 'payload'>) {
  return { name: v.name, description: v.description, payload: v.payload }
}
