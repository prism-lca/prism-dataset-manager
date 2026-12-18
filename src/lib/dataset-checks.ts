/**
 * Advisory completeness checks for a dataset document. These never block a
 * save or a merge; they flag data a reviewer would expect to be filled in.
 * Reference integrity (missing, wrong type, inaccessible) is checked by the
 * database: see check_submission and findUnreachableReferences.
 */
import { supabase } from '@/lib/supabase'
import type { DatasetType } from '@/lib/datasets'
import {
  getLangText, toContactDataSet, toFlowDataSet, toFlowPropertyDataSet, toModelDataSet,
  toProcessDataSet, toSourceDataSet, toUnitGroupDataSet, type DatasetRef, type LangText,
} from '@/lib/ilcd'

export interface DataIssue {
  severity: 'error' | 'warning' | 'info'
  code: string
  message: string
  path?: string
  dataset_id?: string
  target_id?: string
}

const missing = (message: string, path?: string): DataIssue =>
  ({ severity: 'warning', code: 'missing_field', message, path })
const blank = (v: LangText[] | string | undefined) =>
  !(typeof v === 'string' ? v.trim() : v?.some(t => t.text.trim()))
const unlinked = (r: DatasetRef | undefined) => !r?.refObjectId

export function completenessIssues(type: DatasetType, payload: unknown): DataIssue[] {
  const out: DataIssue[] = []
  switch (type) {
    case 'process': {
      const p = toProcessDataSet(payload), info = p.processInformation
      if (blank(info.dataSetInformation.name.baseName)) out.push(missing('Base name is empty.'))
      if (!info.geography.location.trim()) out.push(missing('Location is empty.'))
      if (info.time.referenceYear == null) out.push(missing('Reference year is empty.'))
      if (!p.exchanges.length) out.push(missing('No exchanges are listed.'))
      const ref = info.quantitativeReference.referenceToReferenceFlow
      if (ref == null) out.push(missing('No reference flow is selected.'))
      else if (!p.exchanges.some(e => e.dataSetInternalID === ref))
        out.push(missing(`Reference flow #${ref} is not one of the exchanges.`))
      p.exchanges.forEach(e => {
        if (unlinked(e.referenceToFlowDataSet)) out.push(missing(`Exchange #${e.dataSetInternalID} is not linked to a flow.`))
        if (e.meanAmount == null) out.push(missing(`Exchange #${e.dataSetInternalID} has no amount.`))
      })
      if (unlinked(p.modellingAndValidation.referenceToDataSource)) out.push(missing('No data source is linked.'))
      break
    }
    case 'model': {
      const m = toModelDataSet(payload), info = m.modelInformation
      if (blank(info.dataSetInformation.name.baseName)) out.push(missing('Base name is empty.'))
      if (!m.processInstances.length) out.push(missing('The model contains no processes.'))
      m.processInstances.forEach(i => {
        if (unlinked(i.referenceToProcess)) out.push(missing(`Process instance #${i.dataSetInternalID} is not linked to a process.`))
      })
      const ref = info.quantitativeReference.referenceToReferenceProcess
      if (ref == null) out.push(missing('No reference process is selected.'))
      else if (!m.processInstances.some(i => i.dataSetInternalID === ref))
        out.push(missing(`Reference process #${ref} is not in the model.`))
      break
    }
    case 'flow': {
      const f = toFlowDataSet(payload)
      if (blank(f.flowInformation.dataSetInformation.name.baseName)) out.push(missing('Base name is empty.'))
      if (!f.modellingAndValidation.typeOfDataSet) out.push(missing('Flow type is not set.'))
      if (!f.flowProperties.length) out.push(missing('No flow properties are listed.'))
      f.flowProperties.forEach(fp => {
        if (unlinked(fp.referenceToFlowPropertyDataSet)) out.push(missing(`Flow property #${fp.dataSetInternalID} is not linked.`))
      })
      const ref = f.flowInformation.quantitativeReference.referenceToReferenceFlowProperty
      if (ref == null) out.push(missing('No reference flow property is selected.'))
      else if (!f.flowProperties.some(fp => fp.dataSetInternalID === ref))
        out.push(missing(`Reference flow property #${ref} is not listed.`))
      break
    }
    case 'flow_property': {
      const fp = toFlowPropertyDataSet(payload)
      if (blank(fp.flowPropertiesInformation.dataSetInformation.name)) out.push(missing('Name is empty.'))
      if (unlinked(fp.flowPropertiesInformation.quantitativeReference.referenceToReferenceUnitGroup))
        out.push(missing('No reference unit group is linked.'))
      break
    }
    case 'unit_group': {
      const u = toUnitGroupDataSet(payload)
      if (blank(u.unitGroupInformation.dataSetInformation.name)) out.push(missing('Name is empty.'))
      if (!u.units.length) out.push(missing('No units are listed.'))
      const ref = u.unitGroupInformation.quantitativeReference.referenceToReferenceUnit
      if (ref == null) out.push(missing('No reference unit is selected.'))
      else if (!u.units.some(x => x.dataSetInternalID === ref)) out.push(missing(`Reference unit #${ref} is not listed.`))
      u.units.forEach(x => { if (!x.name.trim()) out.push(missing(`Unit #${x.dataSetInternalID} has no name.`)) })
      break
    }
    case 'source': {
      const s = toSourceDataSet(payload)
      if (blank(s.sourceInformation.dataSetInformation.shortName)) out.push(missing('Short name is empty.'))
      if (!s.sourceInformation.dataSetInformation.sourceCitation.trim()) out.push(missing('Citation is empty.'))
      break
    }
    case 'contact': {
      const c = toContactDataSet(payload)
      if (blank(c.contactInformation.dataSetInformation.shortName)) out.push(missing('Short name is empty.'))
      if (blank(c.contactInformation.dataSetInformation.name)) out.push(missing('Name is empty.'))
      break
    }
  }
  const admin = (payload as { administrativeInformation?: { dataSetVersion?: string } } | null)?.administrativeInformation
  if (!admin?.dataSetVersion?.trim()) out.push(missing('Data set version is empty.'))
  out.push(...unlinkedDescriptions(payload))
  return out
}

/** References that name something (shortDescription) but point at no dataset. */
function unlinkedDescriptions(payload: unknown): DataIssue[] {
  const out: DataIssue[] = []
  function walk(v: unknown, path: string) {
    if (Array.isArray(v)) return v.forEach((c, i) => walk(c, `${path}/${i}`))
    if (!v || typeof v !== 'object') return
    const o = v as Record<string, unknown>
    if ('refObjectId' in o && !o.refObjectId) {
      const label = typeof o.shortDescription === 'string' ? o.shortDescription
        : Array.isArray(o.shortDescription) ? getLangText(o.shortDescription as LangText[], 'en') : ''
      if (label.trim()) out.push({ severity: 'warning', code: 'unlinked_reference', path,
        message: `"${label}" is described but not linked to a dataset.` })
    }
    for (const [k, c] of Object.entries(o)) walk(c, `${path}/${k}`)
  }
  walk(payload, '')
  return out
}

/** Every linked reference in a payload, with its JSON path. */
export function referenceTargets(payload: unknown): { id: string; path: string }[] {
  const out: { id: string; path: string }[] = []
  function walk(v: unknown, path: string) {
    if (Array.isArray(v)) return v.forEach((c, i) => walk(c, `${path}/${i}`))
    if (!v || typeof v !== 'object') return
    const o = v as Record<string, unknown>
    if (typeof o.refObjectId === 'string' && o.refObjectId) out.push({ id: o.refObjectId.toLowerCase(), path })
    for (const [k, c] of Object.entries(o)) walk(c, `${path}/${k}`)
  }
  walk(payload, '')
  return out
}

/**
 * References the current viewer cannot open: the target is missing, or it is
 * private to someone else. Row-level security hides both the same way.
 */
export async function findUnreachableReferences(payload: unknown): Promise<DataIssue[]> {
  const refs = referenceTargets(payload)
  if (!refs.length || !supabase) return []
  const ids = [...new Set(refs.map(r => r.id))]
  const found = new Set<string>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from('datasets').select('id').in('id', ids.slice(i, i + 200))
    if (error) throw error
    data.forEach(d => found.add(d.id))
  }
  return refs.filter(r => !found.has(r.id)).map(r => ({
    severity: 'error', code: 'reference_unreachable', path: r.path, target_id: r.id,
    message: 'Linked dataset is missing or not accessible to you.',
  }))
}

export function summarize(issues: DataIssue[]) {
  return {
    errors: issues.filter(i => i.severity === 'error').length,
    warnings: issues.filter(i => i.severity === 'warning').length,
  }
}
