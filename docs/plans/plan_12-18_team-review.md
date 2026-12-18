# Team Review: Submission Validation, Version History and Tagged Releases

December 18, 2026 · Faith's review-features work (branch `faith-dec-17`)

Clickable mockup with sample data (no Supabase needed):
https://claude.ai/artifact/HFuFTwFJxGwuKQupT43d42

## Goals and status

| Goal | Status |
| --- | --- |
| **Submission validation**: flag missing or inaccessible dataset references before a member submits a proposal | Built |
| **Version history and restore**: save approved versions and let the owner restore an earlier version | Built, with owner and admin roles |
| **Tagged releases**: freeze a named version of the full team dataset collection for export and citation | Built (JSON export) |

## How it works: pull requests for datasets

Team datasets work like the `main` branch in git. Nobody edits them directly.

1. **Edit.** A member edits a team dataset, or creates a new one. The form flags
   missing fields and links that are missing or not accessible while they type.
2. **Draft.** Saving puts the change into a draft submission, like a draft pull
   request. One submission can hold several creates, updates and deletes.
3. **Checks.** The draft is checked against the team's current data, and re-checked
   every 30 seconds while it is open on screen.
4. **Submit.** **Submit for review** is blocked until every blocking check passes.
5. **Review.** Teammates comment, approve or request changes.
6. **Sign-off.** Each changed dataset needs approval from its owner or a team
   admin, like code owners on GitHub.
7. **Merge.** The whole submission applies in one step, and every change is
   recorded in the version history.

## Roles and permissions

- **Dataset owner:** the person who created the dataset. For a personal dataset
  moved into a team, it is the person who moved it.
- **Team admin:** oversees every team dataset. The person who creates a team
  starts as its admin, and admins can promote other members.

| Action | Member | Dataset owner | Team admin |
| --- | --- | --- | --- |
| Propose changes, comment, review | ✓ | ✓ | ✓ |
| Sign off on changes to a dataset | – | ✓ (own datasets) | ✓ (any) |
| Restore or undo an earlier version | – | ✓ (own datasets) | ✓ (any) |
| Revert a merged submission | – | ✓ if they own every dataset it touched | ✓ |
| Create a tagged release | – | – | ✓ |
| Manage members and roles | – | – | ✓ |

The database enforces sign-off: nothing merges into a dataset without
approval from its owner or an admin. The app shows the restore, undo and revert
buttons only to the people in the table. Because any restore still needs owner
or admin sign-off to merge, a member cannot push one through alone.

## Feature details

### 1. Submission validation

**Blocking checks.** These prevent submitting and merging:
- a reference to a dataset that does not exist;
- a reference to the wrong type of dataset (for example, a Process where a Flow
  is expected);
- a reference to private data outside the team;
- a deletion that would break other datasets that still reference it;
- a dataset that changed in the team data after the edit began. It is marked
  "out of date", and **Update from main** merges the newer team changes in field
  by field, asking only about fields both sides changed;
- a reference to a dataset that only exists in another open submission. The
  message names that submission so it can be merged first.

**Warnings.** These do not block anything:
- empty key fields: names, reference flow, units, exchange amounts, data set
  version and similar;
- references that name something but are not linked to a dataset.

**Context.** The checks also note how many other datasets will see the change.

**Where checks appear:**
- in every dataset form, before saving;
- on each submission page, refreshed live;
- on every dataset page, as "Data checks".

**Draft stage.** Drafts can be commented on but not approved. The database
refuses to submit a draft while any check fails.

### 2. Review and sign-off

- Merging needs:
  - a current approval from a teammate other than the author;
  - no outstanding change requests;
  - sign-off from the owner of each changed dataset, or a team admin.
- An approval given before the latest edit to the changes no longer counts, and
  the page marks it as outdated.
- The merge button lists exactly what is still blocking.

### 3. Version history, restore and undo

- Every create, edit, import, restore and merge saves a full numbered version,
  recording who made it and, for merges, which submission it came from.
- Each dataset page shows a version timeline. Each entry can expand to show the
  changed fields, and to preview what restoring that version would change.
- **Restore** brings back any earlier version as a new version, so history is
  never lost and a restore can itself be undone.
  - Personal datasets restore immediately.
  - For team datasets, the owner or an admin proposes the restore as a
    submission.
- **Undo last change** goes back one version the same way.
- **Revert this submission** (like `git revert`) opens a new draft that undoes
  everything a merged submission did:
  - edits are reversed field by field, so later work on other fields is kept;
  - fields changed again since the merge keep their newer values, and the
    revert's description lists them;
  - datasets the submission created are proposed for deletion;
  - datasets it deleted are recreated from a copy saved when the deletion merged.
- Existing datasets start with one baseline version when the migration runs.

### 4. Tagged releases

- Admins create a release with a tag (for example `v1.0`), a name and release
  notes. It freezes the exact version of every team dataset at that moment.
- Releases are never edited or deleted, so a citation always leads to the same
  data.
- Each release page has:
  - a copyable citation, for example "LCA Lab (2027). Spring 2027 dataset
    (Version v1.0) [Data set]. PRISM LCA. <link>";
  - a JSON export containing exactly the frozen versions, plus a manifest;
  - the list of every dataset in the release and its frozen version.
- Frozen versions are kept even if a dataset is later deleted.
- Each dataset's history shows which releases include each version.

## What changed in the code

### Database

All database changes are in one new migration,
`supabase/migrations/202612180001_team_review.sql`.

**New tables:**
- `teams` and `team_members` (role: admin or member)
- `dataset_versions`
- `submissions` (draft, open, merged or closed)
- `submission_changes`
- `submission_reviews`
- `releases` and `release_items`

**Changes to `datasets`:**
- a `team_id` column;
- read access for team members;
- team datasets cannot be edited directly; changes arrive only through a merge.

**Updated reference rule:** a private dataset may reference only private
datasets from the same team, or the same owner's personal data. Every teammate
can therefore open everything a team dataset depends on.

**Database functions:**
- **Teams:** `create_team`, `add_team_member`, `remove_team_member`,
  `set_team_member_role`, `move_datasets_to_team`
- **Submissions:** `check_submission`, `submit_submission`,
  `submission_review_state`, `merge_submission`
- **History:** `restore_dataset_version`
- **Releases:** `create_release`

**Triggers:**
- record a version on every content change;
- keep proposed changes consistent with the team's data;
- allow a submission to open only through Submit;
- remove a deleted dataset's history unless a release froze it.

### App (React)

**New pages:**
- Submissions list (`/submissions`)
- Submission detail (`/submissions/:id`)
- Releases (`/releases`) and release detail (`/releases/:id`)
- Teams (`/teams`)

The sidebar has a new "Review" group linking to them.

**Dataset pages** have a new panel with data checks, draft and open submissions
touching the dataset, the version history with restore and undo, and "Move into
a team".

**All seven dataset forms:**
- run checks before saving;
- save team edits into a draft submission (new or existing) instead of changing
  team data directly.

**The dataset list** shows a "Team" scope and a "propose a change" action for
team datasets.

**New code modules:**
- `src/lib/submissions.ts`
- `src/lib/versions.ts`
- `src/lib/releases.ts`
- `src/lib/teams.ts`
- `src/lib/dataset-checks.ts`
- `src/lib/json-diff.ts` (field-level diff and three-way merge)
- `src/components/review/`

**Documentation:** the README and `docs/database/database-structure.md`
describe the new tables and rules.

## How it was checked

Following the team's direction, no new test suite was written; the testing team
is covering that.

- The migration was applied to a disposable local PostgreSQL database on top of
  all earlier migrations. The full flow was then run through as three different
  users, and these were confirmed:
  - partial team moves are rejected;
  - direct edits to team data are blocked;
  - checks flag missing references, out-of-date changes and broken dependents;
  - drafts cannot be opened for review without passing checks;
  - a regular member's approval does not count as sign-off, but the owner's
    does;
  - approvals go stale after an edit;
  - only admins can create releases, and duplicate tags are rejected;
  - released versions stay readable after their dataset is deleted;
  - reverting a merged deletion recreates the dataset.
- This testing found and fixed two bugs: a reference-access rule that let some
  invalid references through, and a release permission that matched the wrong
  record.
- Type checking, lint, the production build and all 36 existing unit tests pass.
- **Not yet done:** trying the app in a browser against the real Supabase
  project.

## Deploying

1. In the Supabase SQL editor, run
   `supabase/migrations/202612180001_team_review.sql` after the earlier
   migrations.
2. Deploy the frontend after that, because dataset pages now read `team_id`.
3. Each person signs in once, so they can be added to a team by email.

## Known limits and next steps

- Release export is JSON. An openLCA-format export of a whole release would need
  work in the external LCA engine, which currently exports one model at a time.
- Personal datasets deleted directly cannot be restored. Team datasets deleted
  through a merged submission can be brought back by reverting that submission.
- Personal and team data cannot reference each other's private datasets. Move
  dependencies into the team together; "Move into a team" does this
  automatically.
- If a dataset's owner is also the only admin and is the author of the change,
  someone else must be made an admin to sign off.
- Possible next steps: notifications when a review or sign-off is needed, and a
  way to transfer dataset ownership.
