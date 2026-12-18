/**
 * Field-level diffs and three-way merges for dataset documents.
 *
 * Paths use JSON Pointer style segments. Arrays whose items carry an identity
 * (dataSetInternalID, or lang for multilingual text) are compared item by item
 * and shown as `[id:3]` / `[lang:en]`; other arrays are compared as one value.
 */
import { sameJson } from '@/lib/lossless-edits'

export interface FieldChange { path: string; before: unknown; after: unknown }
export interface MergeConflict { path: string; base: unknown; ours: unknown; theirs: unknown }
export type Resolution = 'ours' | 'theirs'
export interface MergeResult<T> { merged: T; conflicts: MergeConflict[] }

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function itemKey(v: unknown): string | undefined {
  if (!isObject(v)) return undefined
  if (v.dataSetInternalID != null) return `id:${v.dataSetInternalID}`
  if (typeof v.lang === 'string') return `lang:${v.lang}`
  return undefined
}
/** Map of identity → item, or null when the array has no stable identities. */
function keyed(value: unknown): Map<string, unknown> | null {
  if (!Array.isArray(value)) return null
  const map = new Map<string, unknown>()
  for (const item of value) {
    const key = itemKey(item)
    if (key === undefined || map.has(key)) return null
    map.set(key, item)
  }
  return map
}
function segment(key: string) { return key.replaceAll('~', '~0').replaceAll('/', '~1') }
const clone = <T,>(v: T): T => (v === undefined ? v : structuredClone(v))

export function diffJson(before: unknown, after: unknown, path = ''): FieldChange[] {
  if (sameJson(before, after)) return []
  if (isObject(before) && isObject(after)) {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .flatMap(k => diffJson(before[k], after[k], `${path}/${segment(k)}`))
  }
  const a = keyed(before), b = keyed(after)
  if (a && b) {
    return [...new Set([...a.keys(), ...b.keys()])]
      .flatMap(k => diffJson(a.get(k), b.get(k), `${path}/[${k}]`))
  }
  return [{ path: path || '/', before, after }]
}

/**
 * Merge `ours` (the proposed change) and `theirs` (current main), both derived
 * from `base`. Edits to different fields combine; edits to the same field with
 * different results are conflicts unless `resolutions` picks a side.
 */
export function mergeJson<T>(base: T, ours: T, theirs: T,
  resolutions: Record<string, Resolution> = {}): MergeResult<T> {
  const conflicts: MergeConflict[] = []
  function merge(b: unknown, o: unknown, t: unknown, path: string): unknown {
    if (sameJson(o, t)) return clone(o)
    if (sameJson(b, o)) return clone(t)
    if (sameJson(b, t)) return clone(o)
    if (isObject(o) && isObject(t) && (b === undefined || isObject(b))) {
      const bo = (b ?? {}) as Record<string, unknown>
      const out: Record<string, unknown> = {}
      for (const k of new Set([...Object.keys(t), ...Object.keys(o)])) {
        const v = merge(bo[k], o[k], t[k], `${path}/${segment(k)}`)
        if (v !== undefined) out[k] = v
      }
      return out
    }
    const ko = keyed(o), kt = keyed(t), kb = b === undefined ? new Map() : keyed(b)
    if (ko && kt && kb) {
      const out: unknown[] = []
      for (const k of new Set([...kt.keys(), ...ko.keys()])) {
        const v = merge(kb.get(k), ko.get(k), kt.get(k), `${path}/[${k}]`)
        if (v !== undefined) out.push(v)
      }
      return out
    }
    const p = path || '/'
    const choice = resolutions[p]
    if (choice) return clone(choice === 'ours' ? o : t)
    conflicts.push({ path: p, base: b, ours: o, theirs: t })
    return clone(o)
  }
  return { merged: merge(base, ours, theirs, '') as T, conflicts }
}

/** Short human label for a path, e.g. "processInformation › name › baseName [en]". */
export function describePath(path: string): string {
  if (path === '/') return 'Whole document'
  return path.split('/').filter(Boolean)
    .map(s => s.replaceAll('~1', '/').replaceAll('~0', '~'))
    .map(s => s.startsWith('[lang:') ? `[${s.slice(6, -1)}]` : s.startsWith('[id:') ? `#${s.slice(4, -1)}` : s)
    .join(' › ')
}

export function formatValue(value: unknown): string {
  if (value === undefined) return '(absent)'
  if (value === null || value === '') return '(empty)'
  if (typeof value === 'string') return value
  return JSON.stringify(value)
}
