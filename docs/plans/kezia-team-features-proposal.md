# Plan: Team Features (Kezia's part)
Branch: kezia-team-features · Owner: Kezia

Clickable mock: [kezia-team-features-mock.html](kezia-team-features-mock.html) (download and open in a browser, or see https://prism-lca.github.io/prism-mock/team-features.html).

## Goal
Give PRISM users a way to work on LCA datasets together as a team. This
covers the features from the Dec 4 meeting table that list Kezia as the idea
source or assignee. It is built separately from Faith's `faith-dec-17`
branch: it reuses her ideas (team tables, admin checks, add by email) but has
its own migration and pages.

## Acceptance criteria
- [ ] **My Teams**: I can create a team (name + description) and see every
      team I belong to with my role in each.
- [ ] **Invitations**: Owners/Admins invite people by email. The invitee sees
      the invite on My Teams and can Accept or Decline. Pending invites can be
      cancelled.
- [ ] **Members**: I can see each member's role. The Owner can change roles;
      Owners/Admins can remove members; anyone can leave (except the Owner).
- [ ] **Role permissions**: Owner, Admin and Member rights are enforced in
      the database and shown in a "Who can do what" table.
- [ ] **Team Overview**: description, member count, process and flow counts,
      pending reviews, and recent activity. The Owner can edit name and
      description.
- [ ] **Team Data**: browse the team's shared processes and flows (and other
      types), with search and a type filter.
- [ ] **Submit for review**: from one of my datasets I can submit it to a
      team. Its private dependencies (flows, units…) are included
      automatically. Owners/Admins approve or reject it; approved items appear
      in Team Data. The submitter can withdraw a pending submission.
- [ ] **Activity Log**: every team change (team created/edited, invitations
      sent/cancelled/accepted/declined, members joined/removed/left, role
      changes, data submitted/approved/rejected/withdrawn/added/updated/
      removed) is recorded automatically with who and when, and only team
      members can read it.

### Collaboration extras (added after the Dec 18 review)
- [ ] **Notifications**: a bell in the header lists invitations, new submissions
      to review, approvals/rejections, role changes, removals and released claims.
- [ ] **Invite link**: Owners/Admins create a link (role + 1/7/30-day expiry),
      copy it, replace it or turn it off. `/join/<code>` previews the team first.
- [ ] **Review rules**: the Owner sets how many approvals are needed (1–3) and
      whether Members may review. Nobody reviews their own submission.
- [ ] **Leave/remove safeguards**: confirmation dialogs list open work; pending
      submissions are withdrawn and claims released automatically. Deleting a
      team requires typing its name and notifies members.
- [ ] **Copy to My Data**: copies a team dataset and the team datasets it links
      to into your own private datasets (links remapped, public links kept).
- [ ] **Claim for editing**: shows "X is editing"; Owners/Admins can force-release
      a stale claim (the claimer is notified).
- [ ] **Tags**: added when submitting or edited later (contributor or
      Owner/Admin); Team Data filters by tag.
- [ ] **Export team data**: one JSON file (all or current view); logged.
- [ ] **Contributor summary**: Shared / Reviewed / Rejected / Last active per member.
- [ ] **Activity export**: CSV of the current filters; filter by person.
- [ ] **Names and profile**: Members shows first and last name with the email
      below. Each person can edit their own name and email ("Edit profile");
      an email change is confirmed through a link sent to the new address.
- [ ] **Per-dataset history**: History tab in each team dataset.

### Team page layout
Overview · Team Data · Reviews (badge) · Members · Activity · Settings
(Owner) / Roles & Settings (others). Settings order: profile → review rules →
invite link → roles & permissions → danger zone (or Leave team).

## Roles
| Action | Owner | Admin | Member |
| --- | --- | --- | --- |
| View team, members, data, activity | ✅ | ✅ | ✅ |
| Submit a dataset for review | ✅ | ✅ | ✅ |
| Copy / export team data, claim datasets | ✅ | ✅ | ✅ |
| Invite / cancel invitations, manage invite link | ✅ | ✅ | — |
| Approve / reject submissions | ✅ | ✅ | only if the Owner allows |
| Remove members (not Owner or other Admins) | ✅ | ✅ | — |
| Remove shared datasets from the team | ✅ | ✅ | — |
| Edit team name, description and review rules | ✅ | — | — |
| Change roles | ✅ | — | — |
| Delete team | ✅ | — | — |

The person who creates a team is its Owner. There is exactly one Owner.

## What will change
**Database** (`supabase/migrations/202612180002_team_features.sql`):
- `teams`, `team_members` (owner/admin/member), `team_invitations`
  (pending → accepted/declined/cancelled).
- `team_datasets`: read-only copies (snapshots) of datasets shared with a
  team. Personal datasets are not changed or moved, so existing ownership and
  reference rules stay as they are.
- `team_submissions` and `team_submission_items`: a dataset submitted for
  review, with a snapshot of it and of its private dependencies.
- `team_activity`: filled only by database triggers, so the log cannot be
  skipped or faked from the app.
- All writes go through checked functions (`create_team`, `invite_to_team`,
  `respond_to_invitation`, `submit_dataset_to_team`, `review_submission`, …).
  Row level security lets only team members read team rows.

**App pages** (sidebar group "Teams"):
- `/teams` My Teams (invitations + team cards + create team)
- `/teams/:id` Team Overview
- `/teams/:id/members` Members (+ invite dialog + permissions table)
- `/teams/:id/data` Team Data (shared datasets + pending review)
- `/teams/:id/activity` Activity Log
- "Submit to team" button on dataset detail pages for datasets I own.

## Testing steps
Database (automatic): run the SQL test file on a disposable local Postgres:
```
psql -X -v ON_ERROR_STOP=1 -d TEST_DB \
  -f supabase/tests/bootstrap.sql -f supabase/seed.sql \
  -f supabase/migrations/202609160001_multi_user_import.sql \
  -f supabase/migrations/202610100001_dataset_references.sql \
  -f supabase/migrations/202612180002_team_features.sql \
  -f supabase/tests/team_features.sql
# and, on a fresh database, the same files ending with
  -f supabase/tests/team_features_collab.sql
```

By hand (needs the migration applied to a Supabase project and two accounts):
1. Sign in as A. Teams → Create team "Apparel Lab". It shows on My Teams as Owner.
2. Members → Invite B by email as Member. It appears as Invited; Activity shows it.
3. Sign in as B. My Teams shows the invitation → Accept. B now sees the team.
4. As B, open one of your processes → Submit to team → Apparel Lab.
5. As B, Team Data shows it under Pending review with "Withdraw"; no Approve.
6. As A, Team Data → Approve. The process and its flows appear in the list.
7. As A, Members → change B to Admin, then back; remove B. Each step appears
   in Activity with who and when.
8. As A, edit the team description from Overview; counts and recent activity update.
9. As A, Settings → set 2 approvals, create an invite link, copy it. As a third
   account open the link, see the team preview, join. A gets a notification.
10. As B, submit a dataset with a tag. A and another Admin each approve; it
    shows "1 of 2" until the second approval. B's bell shows both.
11. In Team Data: claim a dataset (others see "… is editing"), edit its tags,
    open History, Export, and Copy to My Data (opens your new copy).
12. Activity → filter by person → Export CSV. Members shows contribution counts.
13. Leave the team as B with a pending submission: the dialog warns and the
    submission is withdrawn.
