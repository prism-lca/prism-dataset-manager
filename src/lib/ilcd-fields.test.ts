import { describe, expect, it } from 'vitest'
import { applyFormEdits } from './lossless-edits'
import { setLangText, toFlowDataSet, toProcessDataSet } from './ilcd'

describe('TianGong-parity process fields', () => {
  it('reads time, geography, technology and LCI method fields from the payload', () => {
    const ds = toProcessDataSet({
      processInformation: {
        dataSetInformation: { synonyms: [{ lang: 'en', text: 'steel rolling' }] },
        time: { referenceYear: 2020, dataSetValidUntil: 2030, timeRepresentativenessDescription: [{ lang: 'en', text: '2018-2020 average' }] },
        geography: { location: 'CN', descriptionOfRestrictions: [{ lang: 'en', text: 'Eastern provinces' }] },
        technology: { technologicalApplicability: [{ lang: 'en', text: 'Construction steel' }] },
      },
      modellingAndValidation: { LCIMethodPrinciple: 'Attributional', LCIMethodApproaches: 'Allocation - mass' },
      exchanges: [{ dataSetInternalID: 1, dataDerivationTypeStatus: 'Measured' }],
    })
    expect(ds.processInformation.time).toEqual({
      referenceYear: 2020,
      dataSetValidUntil: 2030,
      timeRepresentativenessDescription: [{ lang: 'en', text: '2018-2020 average' }],
    })
    expect(ds.processInformation.geography.location).toBe('CN')
    expect(ds.processInformation.technology.technologyDescriptionAndIncludedProcesses).toEqual([])
    expect(ds.modellingAndValidation.LCIMethodPrinciple).toBe('Attributional')
    expect(ds.modellingAndValidation.useAdviceForDataSet).toEqual([])
    expect(ds.exchanges[0].dataDerivationTypeStatus).toBe('Measured')
  })

  it('defaults new fields on legacy payloads without writing them back on save', () => {
    const raw = { processInformation: { time: { referenceYear: 2019 } }, exchanges: [{ dataSetInternalID: 1, meanAmount: 2 }] }
    const before = toProcessDataSet(raw)
    expect(before.processInformation.time.dataSetValidUntil).toBeNull()
    expect(before.exchanges[0].dataDerivationTypeStatus).toBe('')
    expect(applyFormEdits(raw, before, structuredClone(before)).payload).toEqual(raw)
  })

  it('saves an exchange derivation status while keeping hidden exchange data', () => {
    const raw = { exchanges: [{ dataSetInternalID: 1, meanAmount: 2, uncertainty: { sigma: 0.1 } }] }
    const before = toProcessDataSet(raw), after = structuredClone(before)
    after.exchanges[0].dataDerivationTypeStatus = 'Estimated'
    expect(applyFormEdits(raw, before, after).payload).toEqual({
      exchanges: [{ ...raw.exchanges[0], dataDerivationTypeStatus: 'Estimated' }],
    })
  })

  it('editing one time field keeps the reference year', () => {
    const raw = { processInformation: { time: { referenceYear: 2021, extra: 'keep' } } }
    const before = toProcessDataSet(raw), after = structuredClone(before)
    after.processInformation.time = { ...after.processInformation.time, dataSetValidUntil: 2031 }
    expect(applyFormEdits(raw, before, after).payload).toEqual({
      processInformation: { time: { referenceYear: 2021, extra: 'keep', dataSetValidUntil: 2031 } },
    })
  })
})

describe('TianGong-parity flow fields', () => {
  it('reads synonyms, EC number, location of supply and technological applicability', () => {
    const ds = toFlowDataSet({
      flowInformation: {
        dataSetInformation: { ecNumber: '204-696-9', synonyms: [{ lang: 'en', text: 'carbonic anhydride' }] },
        geography: { locationOfSupply: 'GLO' },
        technology: { technologicalApplicability: [{ lang: 'en', text: 'Refrigerant' }] },
      },
    })
    const info = ds.flowInformation
    expect(info.dataSetInformation.ecNumber).toBe('204-696-9')
    expect(info.dataSetInformation.synonyms).toHaveLength(1)
    expect(info.geography.locationOfSupply).toBe('GLO')
    expect(info.technology.technologicalApplicability[0].text).toBe('Refrigerant')
  })

  it('adds a synonym to an existing flow without touching other data', () => {
    const raw = { flowInformation: { dataSetInformation: { casNumber: '124-38-9' } }, flowProperties: [] }
    const before = toFlowDataSet(raw), after = structuredClone(before)
    after.flowInformation.dataSetInformation.synonyms = setLangText([], 'en', 'dry ice')
    expect(applyFormEdits(raw, before, after).payload).toEqual({
      flowInformation: { dataSetInformation: { casNumber: '124-38-9', synonyms: [{ lang: 'en', text: 'dry ice' }] } },
      flowProperties: [],
    })
  })
})
