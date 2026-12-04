# Process and Flow fields: TianGong parity

**Branch:** `Chau-Nguyen` · **Date:** 2026-12-04

## Goal

Bring PRISM's Process and Flow pages closer to TianGong
([lca.tiangong.earth](https://lca.tiangong.earth/#/tgdata/models)). PRISM began as a
clone of TianGong's open-source frontend, `tiangong-lca-next`. TianGong's Process
view shows about 90 ILCD fields and its Flow view about 30; PRISM showed only a
small core of each.

## Implemented features

### 1. Process exchanges: "Data derivation type / status"

- The Inputs and Outputs table used to show "Not interpreted" in this column. It
  now shows the stored value.
- Each exchange in the Process form has a dropdown with the ILCD values: Measured,
  Calculated, Estimated, Unknown derivation, Missing important, Missing unimportant.

### 2. Process: fields TianGong has that PRISM lacked

**Process information tab**
- Synonyms
- Data set valid until
- Time representativeness description
- Geographical representativeness description
- Technology description including background system
- Technical purpose of product or process

**Modelling and validation tab**
- LCI method principle (dropdown of ILCD values)
- LCI method approaches (dropdown of ILCD values)
- Data selection and combination principles
- Data treatment and extrapolations principles
- Use advice for data set

### 3. Flow: fields TianGong has that PRISM lacked

- Synonyms
- EC number
- Location of supply
- Technical purpose of product or waste

These show on the Flow detail page and can be edited in the Flow form.

## Bug fixed along the way

Saving a process after changing its reference year or location replaced the
whole `time` or `geography` object, which would have erased any other fields
stored there. The form now keeps those fields.

## Design notes

- New fields use the ILCD field names and follow PRISM's existing flattened
  payload shape, for example `modellingAndValidation.LCIMethodPrinciple`.
- Edits stay lossless: opening and saving a record without touching the new
  fields leaves its stored data unchanged.
- Dropdowns still show an imported value even when it isn't in the standard list.

## Files changed

- `src/lib/ilcd.ts`: types, defaults, normalizers and ILCD value lists
- `src/pages/ProcessForm.tsx`, `src/pages/ProcessDetail.tsx`
- `src/pages/FlowForm.tsx`, `src/pages/FlowDetail.tsx`
- `src/lib/ilcd-fields.test.ts`: 6 new tests

## Verification

Type-check, lint, all 42 tests and the production build pass. The pages haven't
been checked in a browser yet because the Codespace has no Supabase `.env`.

## Limitations and next steps

- The 77 sample records don't contain these fields, so they appear blank until
  someone fills them in or an import supplies them.
- The PRISM import engine may need to map these fields from ILCD and openLCA files.
- Possible next steps from TianGong: process variable parameters, completeness
  fields, review and validation records, and LCIA results.
