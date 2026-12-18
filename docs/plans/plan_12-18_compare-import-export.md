# Compare, Copy, Import and Export Plan

Prepared for PRISM LCA · 2026-12-18 · Status: **proposal, not built**

## Summary

Today, people can't bring Open Data into their own workspace. Imports save a
whole file or nothing, and exports cover one Model at a time. This plan adds one
shared **compare and choose** step, used by three features:

1. **Copy Open Data to My Data.** Pick datasets, see how they compare with
   what you already have, and choose what to copy.
2. **Import from other databases** (by file). The same step runs after a
   package is converted, so you can untick datasets and avoid duplicates.
3. **Export a selection.** Pick any datasets, not just one Model. Everything
   they depend on is included automatically.

It follows the simplified-GitHub idea used for
[team submissions](../features/team-submissions.md):

| In GitHub | In PRISM |
| --- | --- |
| Fork (take your own copy of shared work) | **Copy to My Data** |
| Diff (see what changed) | **Compare** |
| Choosing which changes to keep | **Keep mine / Replace mine / Keep both** |
| Clone or download a repository | **Export** |

> All screenshots below are **mockups of the proposed screens** in the app's
> current look. None of these screens exist yet.

## What exists today

| Area | Today | Gap |
| --- | --- | --- |
| Open Data → My Data | Nothing. Open Data is view-only. | No way to copy |
| Import | Upload a package in 5 formats, preview, then **Confirm import** saves the whole package or nothing | No selection. Importing the same file twice creates duplicates, because each import gets new IDs. |
| Export | One Model plus everything it depends on, in 5 formats | No selection of other datasets |

What we can build on:

- `datasets.source_id` keeps each imported dataset's original ID, so the same
  dataset can be recognised again.
- `dataset_references` and `dataset_dependencies()` already find everything a
  dataset needs, for example a Process's Flows, their Flow Properties and Unit Groups.
- References from My Data to Open Data are already allowed. A copied or
  imported Process can therefore **link to an Open Data Flow instead of
  duplicating it**.

---

## 1. Copy Open Data to My Data

### Step 1: Pick

Open Data lists get checkboxes. When something is ticked, a bar shows how many
datasets are selected and how many others they need.

![Open Data list with two processes selected](images/compare-import-export/1-pick-open-data.png)

### Step 2: Compare

PRISM adds every dataset the picked ones need (shown as *Needed by …*). It then
compares each one with My Data and gives it a label:

| Label | Meaning | Default action |
| --- | --- | --- |
| **New** | You don't have it | Copy |
| **Already in My Data** | You have an identical one | Skip |
| **Different from yours** | You have it, but some fields differ | You decide |

![Compare and choose step](images/compare-import-export/2-compare-and-choose.png)

### Step 2b: Side by side

For a dataset marked *Different*, **Compare and choose** opens a field-by-field
view with the changed fields highlighted. Then you pick what happens.

![Side-by-side comparison of two versions of a flow](images/compare-import-export/3-side-by-side.png)

- **Keep mine:** your version stays. Copied Processes point to it.
- **Replace mine:** your version is overwritten with the Open Data one.
- **Keep both:** the Open Data version is added as a second dataset.

### Step 3: Confirm

Only the chosen datasets are saved, all at once or not at all, like imports
today. References inside them are pointed at the right datasets: new copies,
your existing ones, or Open Data.

## 2. Import from other databases (by file)

After a package is converted, the import preview becomes the same compare step.
It adds two kinds of match:

- **Imported from this file before:** matched by `source_id`. Unchanged ones
  are skipped, and changed ones go to the side-by-side view.
- **Same as Open Data:** the new dataset can link to the Open Data one instead
  of creating a duplicate.

Each row has a checkbox, so anything unwanted can be left out.

![Import preview with compare and choose](images/compare-import-export/4-import-compare.png)

*Other databases* means "convert their exported files" for now. Connecting
directly to a live database, such as the PRISM LCA server or TianGong, is listed
under later work.

## 3. Export a selection

Pick datasets from My Data (Open Data, and later team data, from the *From*
menu), choose a format and download. Datasets the picked ones need are listed
and included, so the file opens correctly in other LCA software.

![Export with selected datasets and their dependencies](images/compare-import-export/5-export-selection.png)

---

## How comparing works

1. **Match.** Two datasets are "the same dataset" if they have the same
   `source_id` and type. Copies made from Open Data record the Open Data ID they
   came from, which is the same idea as a fork remembering its original.
2. **Compare.** Compare the fields the dataset pages show (name, location,
   comments, version and so on) for the highlighted list. A full comparison of
   the stored data is available behind *Show all differences*.
3. **Identical** means the stored data is equal after ignoring timestamps and
   IDs that PRISM assigns itself.

## Building blocks

| Piece | Where | Notes |
| --- | --- | --- |
| `compare_datasets` | Shared TypeScript helper | Field list per type plus a full-data comparison. Unit-tested. Reused for team review later. |
| Compare-and-choose screen | Shared React component | Used by copy, import and team review |
| `copy_datasets(ids, decisions)` | Database function | All at once or not at all. Remaps references, sets `created_by` and `private`, and records where each copy came from. |
| Import changes | `ImportOpenLca.tsx`, import function | Accept the per-dataset decisions. The rest of the current import path stays. |
| Export changes | `ExportOpenLca.tsx`, export call | Accept a list of dataset IDs instead of one Model |
| `copied_from` link | Small migration | Remembers which Open Data dataset a copy came from |

## Suggested order

1. **Compare helper and side-by-side view.** This is the smallest useful piece,
   and team review needs it too.
2. **Copy Open Data to My Data**, with the compare step.
3. **Import uses the compare step**: untick datasets, skip duplicates, link to Open Data.
4. **Export a selection.**

Each step ships separately and is marked "test" until it has been checked,
like team submissions.

## To decide as a team

- **Who builds what.** Copying Open Data to My Data was assigned to another
  teammate. The shared compare step is used by import, copying and team
  review, so it should be built once and agreed early.
- **"Keep both" names.** Add a suffix like "(Open Data)", or ask for a new name?
- **Updates to Open Data.** Should My Data show "a newer version is available"
  when the original changes? (That's like pulling updates from the original
  on GitHub.)
- **Export from team data**, once team review exists.

## Later

- Connecting directly to other live databases instead of using files.
- Choosing field by field when merging two versions. That's the same problem as
  team merge conflicts, so it should be designed with that work.
