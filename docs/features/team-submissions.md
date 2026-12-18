put# Team submissions (test feature)

**Branch:** `Chau-team-submission-feature` · **Date:** 2026-12-18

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

The *My teams* and *Submissions* pages open with a short guide that explains these
ideas and the five steps below. **Got it** hides it on that browser, and *How team
sharing works* brings it back.

## How it works

1. **Create or join a team** (sidebar → *My teams*). The person who creates a team
   receives an 8-character join code to share. Teammates enter the code to join.
2. **Submit a dataset.** Open any dataset in your My Data. A *Share with your
   team* panel appears under it. Choose a team, describe what the dataset adds or
   changes, and submit.
3. **Follow it** (sidebar → *Submissions*). The list can be filtered by team, by
   who submitted (me or everyone), and by status. Statuses use plain words:
   *Waiting for review*, *Merged*, *Not accepted*, *Withdrawn*.
4. **Withdraw** your own submission while it is still waiting. To send an updated
   version, withdraw it and submit again, which takes a new snapshot.

A submission is a **snapshot**, like a commit. Editing or deleting your My Data
dataset afterward does not change what the team sees.

## Screenshots

These come from the real pages, run in a local preview with sample data that
doesn't connect to the database. The *Merged* and *Not accepted* rows show
how finished submissions will look once review is built.

**1. First visit: the guide** (My teams)

![My teams page with the guide open](images/team-submissions/1-teams-guide.png)

**2. After creating a team:** the join code to share, and the members

![My teams page with one team](images/team-submissions/2-teams-created.png)

**3. A dataset in My Data**, with the *Share with your team* panel

![Flow detail page with the submit panel](images/team-submissions/3-dataset-submit-panel.png)

**4. Submitting:** choose the team and say what changed

![Submit dialog](images/team-submissions/4-submit-dialog.png)

**5. Submitted**

![Confirmation under the dataset](images/team-submissions/5-submitted.png)

**6. Submissions list** (everyone in the team)

![Submissions table with all statuses](images/team-submissions/6-submissions-everyone.png)

**7. One submission**, waiting for review

![Submission detail page](images/team-submissions/7-submission-detail.png)

**8. Withdrawing**

![Withdraw confirmation](images/team-submissions/8-withdraw-confirm.png)

**9. Withdrawn**

![Withdrawn submission](images/team-submissions/9-withdrawn.png)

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
- **Open Data → My Data:** copying with a comparison, letting you choose which datasets to import.
- **Dependencies:** a submitted Process still points at Flows in your My Data,
  which teammates can't open. Submitting related datasets together is still to
  be decided.
- **Conflicts:** two submissions that change the same team dataset.
- **Team management:** leaving a team, removing members, changing the join code.
