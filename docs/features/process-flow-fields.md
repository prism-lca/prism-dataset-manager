# Process and Flow fields: TianGong parity

**Branch:** `Chau-Nguyen` · **Date:** 2026-12-04 ·
**Plan:** [plan_12-04_process-flow-fields.md](../plans/plan_12-04_process-flow-fields.md)

PRISM began as a clone of TianGong's open-source frontend, `tiangong-lca-next`
([lca.tiangong.earth](https://lca.tiangong.earth/#/tgdata/models)). TianGong's
Process view shows about 90 ILCD fields and its Flow view about 30; PRISM showed
only a small core of each. This update adds three groups of TianGong fields to
PRISM's Process and Flow pages, covering both the detail pages and the edit forms.

| # | Feature | Where it appears |
| --- | --- | --- |
| 1 | Exchange data derivation type / status | Process → Inputs and Outputs |
| 2 | New process fields | Process → Process information, Modelling and validation |
| 3 | New flow fields | Flow → Flow information |

> The screenshots use sample records (*Steel hot rolling*, *Carbon dioxide*). They
> come from a local preview, with the real page components, that doesn't connect
> to the live database.

---

## Feature 1: Exchange data derivation type / status

ILCD records for each exchange how its amount was obtained (field
`dataDerivationTypeStatus`). PRISM used to show "Not interpreted" in this column.

**What's new**

- The process page shows the stored value in the **Data derivation type /
  status** column.
- The edit form has a dropdown on each exchange with the ILCD values: Measured,
  Calculated, Estimated, Unknown derivation, Missing important, Missing unimportant.

**Process page → Inputs and Outputs** (the table is scrolled right to show the column)

![Process detail: Data derivation type / status column](images/process-flow-fields/1c-process-detail-io-scrolled.png)

**Edit process → Inputs and Outputs**

![Process edit: derivation dropdown on each exchange](images/process-flow-fields/1b-process-edit-io.png)

---

## Feature 2: New process fields

**Process information tab**

| Field | Stored at | Type |
| --- | --- | --- |
| Synonyms | `processInformation.dataSetInformation.synonyms` | Multilingual text |
| Data set valid until | `processInformation.time.dataSetValidUntil` | Year |
| Time representativeness description | `processInformation.time.timeRepresentativenessDescription` | Multilingual text |
| Geographical representativeness description | `processInformation.geography.descriptionOfRestrictions` | Multilingual text |
| Technology description including background system | `processInformation.technology.technologyDescriptionAndIncludedProcesses` | Multilingual text |
| Technical purpose of product or process | `processInformation.technology.technologicalApplicability` | Multilingual text |

**Modelling and validation tab**

| Field | Stored at | Type |
| --- | --- | --- |
| LCI method principle | `modellingAndValidation.LCIMethodPrinciple` | Dropdown (Attributional, Consequential, …) |
| LCI method approaches | `modellingAndValidation.LCIMethodApproaches` | Dropdown (Allocation - mass, Substitution - BAT, …) |
| Data selection and combination principles | `modellingAndValidation.dataSelectionAndCombinationPrinciples` | Multilingual text |
| Data treatment and extrapolations principles | `modellingAndValidation.dataTreatmentAndExtrapolationsPrinciples` | Multilingual text |
| Use advice for data set | `modellingAndValidation.useAdviceForDataSet` | Multilingual text |

**Process page → Process information**

![Process detail: Process information tab](images/process-flow-fields/2a-process-detail-info.png)

**Process page → Modelling and validation**

![Process detail: Modelling and validation tab](images/process-flow-fields/2b-process-detail-model.png)

**Edit process → Process information**

![Process edit: Process information tab](images/process-flow-fields/2c-process-edit-info.png)

**Edit process → Modelling and validation**

![Process edit: Modelling and validation tab](images/process-flow-fields/2d-process-edit-model.png)

---

## Feature 3: New flow fields

| Field | Stored at | Type |
| --- | --- | --- |
| Synonyms | `flowInformation.dataSetInformation.synonyms` | Multilingual text |
| EC number | `flowInformation.dataSetInformation.ecNumber` | Text |
| Location of supply | `flowInformation.geography.locationOfSupply` | Location code (GLO, CN, …) |
| Technical purpose of product or waste | `flowInformation.technology.technologicalApplicability` | Multilingual text |

**Flow page → Flow information**

![Flow detail: Flow information tab](images/process-flow-fields/3a-flow-detail-info.png)

**Edit flow → Flow information**

![Flow edit: Flow information tab](images/process-flow-fields/3b-flow-edit-info.png)

---

## Bug fixed along the way

Saving a process after changing its reference year or location replaced the whole
`time` or `geography` object, which would have erased any other fields stored
there. The form now keeps those fields.

## Design notes

- New fields use the ILCD field names and follow PRISM's existing flattened
  payload shape.
- Edits stay lossless: opening and saving a record without touching the new fields
  leaves its stored data unchanged, and hidden imported data is kept.
- Dropdowns still show an imported value even when it isn't in the standard list.
- No database migration is needed; the fields live inside the existing `payload`
  JSON column.

## Files changed

- `src/lib/ilcd.ts`: types, defaults, normalizers and ILCD value lists
- `src/pages/ProcessForm.tsx`, `src/pages/ProcessDetail.tsx`
- `src/pages/FlowForm.tsx`, `src/pages/FlowDetail.tsx`
- `src/lib/ilcd-fields.test.ts`: 6 new tests

## Verification

- Type-check, lint, all 42 unit tests and the production build pass.
- Each changed page was opened in a headless browser using sample data, with no
  page errors (the screenshots above).

## Limitations and next steps

- The 77 sample records don't contain these fields, so they appear blank until
  someone fills them in or an import supplies them.
- The PRISM import engine may need to map these fields from ILCD and openLCA files.
- Possible next steps from TianGong: process variable parameters, completeness
  fields, review and validation records, and LCIA results.
