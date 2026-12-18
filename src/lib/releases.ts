/**
 * Tagged releases: a named, frozen set of the exact version of every team
 * dataset at one moment, for export and citation. Only team admins create
 * them, and they are never edited or deleted.
 */
import { supabase } from '@/lib/supabase'
import type { DatasetType } from '@/lib/datasets'
import type { DatasetVersion } from '@/lib/versions'

function db() {
  if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  return supabase
}

export interface Release {
  id: string
  team_id: string
  tag: string
  name: string
  description: string | null
  dataset_count: number
  created_by: string
  created_at: string
}
export interface ReleaseItem {
  release_id: string
  dataset_id: string
  version_id: string
  dataset_type: DatasetType
  name: string
  version?: Pick<DatasetVersion, 'version_no'>
}

export async function listReleases(teamId?: string): Promise<Release[]> {
  let q = db().from('releases').select('*').order('created_at', { ascending: false })
  if (teamId) q = q.eq('team_id', teamId)
  const { data, error } = await q
  if (error) throw error
  return data as Release[]
}

export async function getRelease(id: string): Promise<Release | undefined> {
  const { data, error } = await db().from('releases').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as Release | null) ?? undefined
}

export async function listReleaseItems(releaseId: string): Promise<ReleaseItem[]> {
  const rows: ReleaseItem[] = []
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db().from('release_items')
      .select('*, version:dataset_versions(version_no)')
      .eq('release_id', releaseId).order('dataset_type').order('name').range(offset, offset + 499)
    if (error) throw error
    rows.push(...data as ReleaseItem[])
    if (data.length < 500) return rows
  }
}

export async function createRelease(teamId: string, tag: string, name: string, description?: string): Promise<Release> {
  const { data, error } = await db().rpc('create_release', {
    p_team_id: teamId, p_tag: tag.trim(), p_name: name.trim(), p_description: description?.trim() || null,
  })
  if (error) throw error
  return data as Release
}

/** Version ID → releases that froze it, for one dataset's timeline. */
export async function releasesContainingDataset(datasetId: string): Promise<Map<string, { id: string; tag: string }[]>> {
  const { data, error } = await db().from('release_items')
    .select('version_id, release:releases!inner(id, tag)').eq('dataset_id', datasetId)
  if (error) throw error
  const map = new Map<string, { id: string; tag: string }[]>()
  for (const row of data as unknown as { version_id: string; release: { id: string; tag: string } }[]) {
    map.set(row.version_id, [...(map.get(row.version_id) ?? []), row.release])
  }
  return map
}

/**
 * Download the release as one JSON file: a manifest plus every dataset's
 * frozen content. Version payloads are fetched in pages to bound memory per call.
 */
export async function exportRelease(release: Release, teamName: string): Promise<{ blob: Blob; filename: string }> {
  const items = await listReleaseItems(release.id)
  const versions = new Map<string, DatasetVersion>()
  const ids = items.map(i => i.version_id)
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db().from('dataset_versions').select('*').in('id', ids.slice(i, i + 100))
    if (error) throw error
    for (const v of data as DatasetVersion[]) versions.set(v.id, v)
  }
  const missing = items.filter(i => !versions.has(i.version_id))
  if (missing.length) throw new Error(`${missing.length} frozen version(s) could not be read. Nothing was downloaded.`)
  const bundle = {
    manifest: {
      format: 'prism-release', format_version: 1,
      team: teamName, tag: release.tag, name: release.name, description: release.description,
      released_at: release.created_at, dataset_count: items.length,
      citation: citeRelease(release, teamName),
      note: 'References to public Open Data datasets are kept as IDs; public data cannot be edited, so those targets are stable.',
    },
    datasets: items.map(i => {
      const v = versions.get(i.version_id)!
      return { id: i.dataset_id, type: i.dataset_type, name: v.name, description: v.description, version_no: v.version_no, payload: v.payload }
    }),
  }
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
  const safe = `${teamName}-${release.tag}`.replace(/[^A-Za-z0-9._-]+/g, '-')
  return { blob, filename: `${safe}.prism-release.json` }
}

export function releaseUrl(release: Release): string {
  return new URL(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/releases/${release.id}`, window.location.origin).toString()
}

/** A data-set citation in the common "Author (Year). Title (Version) [Data set]. Publisher. URL" form. */
export function citeRelease(release: Release, teamName: string): string {
  const year = new Date(release.created_at).getFullYear()
  return `${teamName} (${year}). ${release.name} (Version ${release.tag}) [Data set]. PRISM LCA. ${releaseUrl(release)}`
}
