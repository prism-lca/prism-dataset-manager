# Team submissions (test feature)

**Branch:** `Chau-team-submission-feature` · **Date:** 2026-12-18

**Related plan:** [Compare, copy, import and export](../plans/plan_12-18_compare-import-export.md) (Open Data → My Data, choosing what to import, exporting a selection)

This is the base of the team submission feature. Team collaboration in PRISM
follows a simplified version of GitHub's workflow, so beginners learn a small set
of ideas they can use later with real version control:

| GitHub idea | PRISM | Status |
| --- | --- | --- |
| Repository | **Team** | Built |
| Your branch / working copy | **My Data** (your private datasets) | Already existed |
| Commit + pull request | **Submission**: a frozen copy of one dataset plus a message | Built |
| Close your own pull request | **Withdraw** | Built |
| Review, merge or close | **Review**: merge into team data or reject | Next |
| Merge conflict | Two submissions change the same team dataset | Later |

The pages are marked "Team (test)" in the sidebar while the feature is being built.
A submission is a **snapshot**, like a commit: editing or deleting your My Data
dataset afterward does not change what the team sees.

The *My teams* and *Submissions* pages open with a short guide that explains these
ideas and the steps in the tutorial below. **Got it** hides it on that browser, and *How team
sharing works* brings it back.

## Tutorial

A step-by-step walkthrough for someone using the feature for the first time.
The screenshots come from the real pages, run in a local preview with sample
data that doesn't connect to the database. The *Merged* and *Not accepted* rows
show how finished submissions will look once review is built.

**Before you start:** sign in (bottom of the sidebar) and have at least one
dataset in your My Data, for example one you added or imported.

### Step 1: Read the guide

Open **My teams** in the sidebar, under *Team (test)*. The first time, a short
guide explains the ideas above. Click **Got it** to hide it. You can bring it
back at any time with **How team sharing works**.

![My teams page with the guide open](images/team-submissions/1-teams-guide.png)

### Step 2: Create or join a team

- **Create a team:** type a name and click **Create team**. You get an
  8-character **join code**. Copy it and send it to your teammates.
- **Join a team:** type the code a teammate gave you and click **Join team**.

Your team then shows up with its join code and members.

![My teams page with one team](images/team-submissions/2-teams-created.png)

### Step 3: Open a dataset in My Data

Go to the dataset you want to share. Under its details there is a **Share with
your team** panel. You only see it on your own My Data datasets, not on Open Data.

![Flow detail page with the submit panel](images/team-submissions/3-dataset-submit-panel.png)

### Step 4: Submit it

Click **Submit to team**, pick the team, and write one sentence on what the dataset
adds or changes, like a commit message. Then click **Submit**.

![Submit dialog](images/team-submissions/4-submit-dialog.png)

A confirmation appears with a link to your submission.

![Confirmation under the dataset](images/team-submissions/5-submitted.png)

> **Good to know:** the team gets a *snapshot*. You can keep editing your own
> copy in My Data, and the team still sees the version you submitted.

### Step 5: Follow your submission

Open **Submissions** in the sidebar. Filter by team, by who submitted (*Me* or
*Everyone*) and by status.

![Submissions table with all statuses](images/team-submissions/6-submissions-everyone.png)

| Status | Meaning |
| --- | --- |
| Waiting for review | A teammate still needs to review it |
| Merged | Accepted and added to the team's data |
| Not accepted | A reviewer decided not to add it |
| Withdrawn | The person who submitted it took it back |

Click a dataset name to see the submission: your message, its status and the
submitted data.

![Submission detail page](images/team-submissions/7-submission-detail.png)

### Step 6: Made more changes? Withdraw and submit again

A dataset can have only one submission waiting per team. To send a newer
version, open your submission, click **Withdraw submission** and confirm.

![Withdraw confirmation](images/team-submissions/8-withdraw-confirm.png)

It is marked **Withdrawn**. Go back to your dataset (step 3) and submit it again.

![Withdrawn submission](images/team-submissions/9-withdrawn.png)

### Common questions

**Can my teammates see my My Data?**
No. They see only what you submit.

**What if I delete my dataset after submitting?**
The submission stays. The team still has the snapshot.

**Why can't I submit an Open Data dataset?**
Submissions come from your own work in My Data. Copying Open Data into My Data
is a separate feature that's still being built.

**Who can withdraw a submission?**
Only the person who submitted it, and only while it is waiting for review.

## Rules (enforced by the database)

- Only team members can see a team, its join code, its members and its submissions.
- You can submit only your own My Data datasets, not Open Data or anyone else's.
- A dataset can have one submission *waiting for review* per team at a time.
- Only the person who submitted can withdraw, and only while it is waiting.
- The browser cannot write these tables directly. All changes go through the
  database functions `create_team`, `join_team`, `submit_dataset` and
  `withdraw_submission`.
- The `datasets` table and its triggers are unchanged.

## Files

- `supabase/migrations/202612180001_team_submissions.sql`: tables, access rules, functions
- `supabase/tests/team_submissions.sql`: database checks covering three users (owner, teammate, outsider)
- `src/lib/teams.ts`, `src/lib/teams.test.ts`: data access and unit tests
- `src/pages/Teams.tsx`, `src/pages/Submissions.tsx`, `src/pages/SubmissionDetail.tsx`
- `src/components/team/`: the submit panel, status labels and the guide
- `src/App.tsx`, `src/components/app-sidebar.tsx`, `src/pages/DatasetDetail.tsx`: routes, sidebar, submit panel

## Verification

- The database checks pass on a local PostgreSQL 15 database after all existing
  migrations. They were also confirmed to fail when an expectation is broken.
- Type-check, lint and all 41 unit tests pass.
- The full flow (create a team, submit, list, view, withdraw) was run in a
  headless browser against a fake backend, with no page errors.

The migration has **not** been applied to the shared Supabase project.

## Not built yet

- **Review:** merge or reject, and where merged team data is stored.
- **Open Data → My Data:** copying with a comparison, letting you choose which
  datasets to import. See the [compare, copy, import and export plan](../plans/plan_12-18_compare-import-export.md).
- **Dependencies:** a submitted Process still points at Flows in your My Data,
  which teammates can't open. Submitting related datasets together is still to
  be decided.
- **Conflicts:** two submissions that change the same team dataset.
- **Team management:** leaving a team, removing members, changing the join code.
