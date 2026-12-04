# Team Baselines and Version History — Work in Progress

Created 2026-12-04 on branch `faith-dec-4`. This is the running plan for team
collaboration. Update it in place as work moves forward: tick items off, add
dates, and note decisions.

Status legend: ✅ done · 🚧 in progress · 🔜 not started

The comparison with other LCA tools and the reasoning behind the order below
are in the [team feature proposal](plan_12-04_team-feature-proposal.md).

## Why

TianGong LCA and openLCA give teams a shared, trusted set of datasets. PRISM
needs the same:

- **A dependable starting point.** Every contributor works from the same
  baseline instead of private copies that drift apart.
- **Recoverable overwrites.** Every accepted version is saved, so a bad change
  can be undone without losing anything.
- **Owner approval.** Nothing enters or changes the baseline until the team
  owner approves it.

## Stage 1 — Teams, baseline, approval, history ✅ built (not yet live)

Commit `dbcc110` on `faith-dec-4`.

- Teams with one owner and members, added by email.
- Shared baseline: team datasets that members can read and nobody edits
  directly.
- Change requests: members propose adding their private datasets or editing
  baseline datasets. Saving a baseline dataset's edit form creates a proposal.
- Owner approves or rejects. Each approval stores an immutable numbered
  version.
- Restore: the owner can bring back any earlier version, which is added as a
  new version so the history only grows.
- Out-of-date edits: a proposal based on an older version can't be approved.
  The contributor resubmits.
- Tests: `supabase/tests/team_baselines.sql` plus unit tests in
  `src/lib/teams.test.ts`. All earlier database suites still pass.
- Design details: [database structure, section 8](../database/database-structure.md).
- Clickable mockup with sample data: https://claude.ai/artifact/WKhJhVEoSMR3B3h2GSTP8x
  (private until shared).

### Going live

1. 🔜 Apply `supabase/migrations/202612040001_team_baselines.sql` to the live
   Supabase project in the SQL editor. **Do this before any frontend deploy:**
   the updated dataset lists request the new `team_id` column. Do not re-run
   `supabase/seed.sql` afterwards.
2. 🔜 Preview privately: add `.env` with the Supabase URL and anon key, run
   `npm run dev`, and walk through create team → add member → propose →
   approve → restore with two real accounts.
3. 🔜 Open a pull request from `faith-dec-4` into `main`. Merging deploys the
   site.

## Stage 2 — Make it usable with real data 🔜

- [ ] **Start a baseline from Open Data.** Let members propose a copy of a
  public dataset, so teams can start from the existing public records.
- [ ] **Data check at submission.** Report reference problems when a proposal
  is submitted, not when the owner tries to approve it.
- [ ] **Add a dataset with what it references** (later). Bundle a dataset and
  the private datasets it depends on into one proposal. The data check covers
  most of this pain first.
- [ ] **Readable diffs.** Show changes field by field (name, location, units,
  exchanges) instead of top-level sections plus raw JSON.
- [ ] **Rebase stale proposals.** One click to re-apply an out-of-date proposal
  onto the current version.

## Stage 3 — Tagged releases 🔜

The core of what TianGong and openLCA offer teams. Builds directly on the
stored versions.

- [ ] Freeze the whole baseline as a named release (for example
  "2026-Q4"), recording which version of each dataset it contains.
- [ ] Export a release in the supported interchange formats.
- [ ] Compare two releases: what was added, changed or retired.

## Stage 4 — Roles and membership 🔜

- [ ] Admin or reviewer role so approvals don't all wait on the owner.
- [ ] Transfer team ownership.
- [ ] Invite by email before the person has signed in.

## Stage 5 — Staying informed 🔜

- [ ] Sidebar badge for pending reviews.
- [ ] Email the owner when something is proposed.
- [ ] Comment threads on proposals.

## Stage 6 — Safety 🔜

- [ ] Retire (mark outdated) instead of delete, keeping history. Baseline
  datasets can't be deleted at all today.

## Known limits of Stage 1

- Only a member's own private datasets can be proposed.
- Baseline datasets may reference only public data or the same team's
  baseline.
- A member whose private datasets reference the baseline can't be removed
  until those references are removed.
- No ownership transfer.

## Decisions log

- 2026-12-04: Chose an owner-approval model with immutable versions and
  restore-as-new-version, so history is never rewritten.
- 2026-12-04: Out-of-date proposals are refused rather than force-approved,
  so an approved change can't be silently undone.
- 2026-12-04: Preview privately before deploying to the live site.
- 2026-12-04: Proposal recommends building next: Start from Open Data, data
  check at submission, then tagged releases. Git-style merge and a full
  reviewer-assignment system are not planned for now.
