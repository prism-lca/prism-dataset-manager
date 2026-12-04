# Team Collaboration Feature Proposal

Created 2026-12-04. A proposal for the PRISM team: what leading LCA tools do
for collaboration, which of their ideas PRISM should adopt, and what to build
next and why. The work tracker for this feature is
[plan_12-04_team-baselines.md](plan_12-04_team-baselines.md).

## Recommendation in brief

Build these three next, in this order:

1. **Start from Open Data** (from TianGong): copy a public dataset into your
   workspace, edit it, and propose it for the team baseline.
2. **Data check before submitting** (from TianGong): validate a proposal when
   it is submitted, not when the owner tries to approve it.
3. **Tagged releases** (from the openLCA Collaboration Server, as used by the
   Federal LCA Commons, and soda4LCA data stocks): freeze the whole baseline
   under a name such as "2026-Q4" that people can cite and export.

Together these turn the version history we already built into a shared,
citable dataset collection. Each one builds on existing tables, and none needs
a new architecture.

## What PRISM has today

Built on branch `faith-dec-4` (Stage 1 in the work tracker):

- Teams with one owner and members.
- A shared baseline that members read but can't edit directly.
- Proposals to add or edit baseline datasets, approved or rejected by the owner.
- An immutable numbered version for every approval, plus restore-as-new-version.
- Out-of-date proposals are refused instead of silently undoing newer work.

## How popular LCA tools handle teams

| Tool | How teams share data | Roles | Review before changes land | History and restore | Releases |
| --- | --- | --- | --- | --- | --- |
| **TianGong LCA** | Separate spaces: Open Data, My Data, Team Data, Commercial Data. Team Data is shared, read-only, and not edited concurrently. | Team: owner, admin, member. Review: a separate set of roles (review admin, review member). | Yes. Data Check, then submit. A review admin assigns reviewers and approves or rejects. | Not described in the public guides. | Not described. |
| **openLCA + LCA Collaboration Server** | Git-style repositories. Users commit, fetch and merge between their local database and the server. | Repository owner, editor, reviewer. Groups own repositories. | Optional. Comments can go to a moderator. Tasks are assigned to reviewers. | Full commit history, diff, download at any commit. No one-click restore. | Releases with release metadata (used by the Federal LCA Commons). |
| **SimaPro multi-user** (now part of One Click LCA) | One shared database server that several users work in at the same time. | Role-based access and permissions. | No documented review workflow. | No documented version history. | No. |
| **One Click LCA** | Projects shared with individual users or the whole licence. "Classified" projects restrict access. | Manager, modifier, read-only. | Internal verification: designs are sent to internal verifiers. | Not described. | No. |
| **soda4LCA / ILCD Life Cycle Data Network** | Nodes publish "data stocks" (curated collections) that other nodes can synchronise. | Node owner decides access. | Network-level review guidance. | Version concept in which one version is used while the next is in progress. | Data stocks act as published, citable collections. |
| **Sphera LCA for Experts (formerly GaBi)** | Enterprise database server products exist. | — | — | — | — |

Sphera's collaboration features aren't publicly documented in enough detail to
compare, so that row is left blank rather than guessed.

## The best idea from each tool

| Tool | Idea worth taking | Why it fits PRISM |
| --- | --- | --- |
| TianGong | **Clear data spaces** (Open, My, Team) and **"copy, edit, contribute back"** | PRISM already has the same three scopes. The missing step is copying Open Data into your own workspace. |
| TianGong | **Data Check before submitting** | Owners shouldn't receive proposals that can't be approved. |
| TianGong | **Admin role** between owner and member | Removes the single-approver bottleneck without a complex reviewer system. |
| openLCA Collaboration Server | **Releases** of a repository | Gives teams a fixed, citable set of datasets for a study or report. |
| openLCA Collaboration Server | **Comments on datasets and fields** | Lets owners ask questions instead of only approving or rejecting. |
| openLCA Collaboration Server | **Compare two points in history** | Answers "what changed since the last release?" |
| One Click LCA | **Simple roles** (manager, modifier, read-only) | Read-only viewers (for example clients or reviewers) are a common need. |
| soda4LCA | **Curated data stocks** | The same idea as releases: a named, homogeneous collection others can rely on. |
| SimaPro | **One shared database** | PRISM already works this way through Supabase. Nothing new to adopt. |

What PRISM should **not** copy:

- **Git-style commit, fetch and merge** (openLCA). It's powerful, but merge
  conflicts on nested LCA data are hard for non-specialists, and the
  openLCA Collaboration Server offers no one-click restore. PRISM's
  proposal-and-approve model, with restore, is easier to use and safer.
- **A full reviewer-assignment system** (TianGong review admin, deadlines,
  assigned reviewers). It suits large public databases. For small teams it adds
  steps without adding safety. Revisit it if PRISM publishes reviewed data to
  Open Data.
- **A distributed network of nodes** (soda4LCA). One hosted database meets
  PRISM's needs.

## What to build now, and why

Each candidate was judged on four questions: does it unblock real use, does
it build on what already exists, how much work is it, and what does it risk?

| Candidate | Unblocks real use | Builds on existing work | Effort | Risk | Verdict |
| --- | --- | --- | --- | --- | --- |
| Start from Open Data | **High.** Teams can't use the public records today. | Datasets, proposals | Small | Low | **Now** |
| Data check at submission | Medium. Prevents dead-end proposals. | Existing reference validation | Small | Low | **Now** |
| Tagged releases | **High.** The core value of TianGong and openLCA for teams. | `dataset_versions` already stores every accepted state. | Medium | Low (additive) | **Now** |
| Admin role | Medium | Team roles | Small | Low | Next |
| Comments on proposals | Medium | Change requests | Medium | Low | Next |
| Field-by-field diffs | Medium | Version rows | Medium | Low | Next |
| Notifications | Medium | — | Medium (email needs a server function) | Low | Next |
| Compare releases | Medium | Releases | Small, once releases exist | Low | After releases |
| Bundle a dataset with its references | Medium | Proposals | Medium | Medium (multi-row approval) | Later. Data check covers most of the pain. |
| Reviewer assignment and deadlines | Low for small teams | — | Large | Medium | Not now |
| Git-style branching and merge | Low | — | Large | High | Not planned |

### 1. Start from Open Data

**Why now:** PRISM's 77 public datasets are the obvious starting point for any
team, but today only your own private datasets can be proposed. TianGong
solves this by letting people copy Open Data into My Data, edit it, and
contribute it.

**Proposed approach:** add a "Copy to My Data" action on public datasets. It
creates a private copy with a new ID and records where it came from, using the
existing `source_id` and `source_version` fields or a new `derived_from`
column. The copy then follows the existing add-to-baseline flow. References
to public datasets remain valid, because baseline datasets may already
reference public data.

### 2. Data check at submission

**Why now:** at the moment, a proposal that references someone's private
dataset is accepted at submission and only fails when the owner approves it.
That wastes the owner's time and confuses contributors. TianGong runs a Data
Check before submission for the same reason.

**Proposed approach:** when a proposal is submitted, run the same reference
rule used at approval and return a list of problems ("references private flow
X: add it to the baseline first"). Show the list in the form before anything
is submitted. Required-field checks per dataset type can be added later as
part of the separate ILCD validation work.

### 3. Tagged releases

**Why now:** a baseline that keeps changing can't be cited in a report. Teams
need to say "this study used PRISM Textiles release 2026-Q4" and get exactly
the same data back later. The openLCA Collaboration Server offers releases
(used by the Federal LCA Commons), and soda4LCA uses data stocks for the same
purpose. PRISM already stores every accepted version, so a release only needs
to record which version of each dataset it contains.

**Proposed approach:**

- New table `team_releases` (team, name, notes, created by, created at) and
  `team_release_items` (release, dataset, version). Both immutable.
- The owner creates a release from the current baseline in one click.
- A release page lists its datasets at their recorded versions, and exports
  them with the existing export formats.
- Later: compare two releases (added, changed, retired).

## Open questions for the team

1. Should "Copy to My Data" keep a visible link to the original public dataset?
2. Who may create releases: owner only, or admins too once that role exists?
3. Should releases ever become public, effectively a team publishing to Open
   Data? If so, that is where a fuller review workflow, like TianGong's, starts
   to earn its cost.
4. Do we need read-only team members (for clients or external reviewers), as
   in One Click LCA?

## Sources

- TianGong LCA: [Data review guide](https://docs.tiangong.earth/en/docs/user-guide/data-review/),
  [Permissions and data spaces](https://docs.tiangong.earth/en/docs/user-guide/permissions-and-data-scopes/)
- openLCA LCA Collaboration Server: [Advanced features](https://greendelta.github.io/lca-collaboration-server-manual/chapter_4_2.html),
  [Basic features](https://greendelta.github.io/lca-collaboration-server-manual/chapter_4_1.html),
  [Product page](https://www.openlca.org/collaboration-server/)
- Federal LCA Commons: [Repository management handbook](https://flcac-admin.github.io/FLCAC-docs/repositorymanagementhandbook)
- openLCA 2 libraries: [Adding a library to a database](https://greendelta.github.io/openLCA2-manual/libraries/adding_library_database.html)
- SimaPro: [Multi-user basics](https://support.simapro.com/en/articles/504668-basics-of-simapro-multi-user),
  [Commercial plans](https://simapro.com/commercial-plans/),
  [SimaPro joins One Click LCA](https://oneclicklca.com/en-us/resources/articles/the-future-of-lca-now-that-simapro-is-part-of-one-click-lca)
- One Click LCA: [User rights](https://help.oneclicklca.com/en/articles/275662-understanding-user-rights-in-one-click-lca),
  [Classified projects](https://help.oneclicklca.com/en/articles/436493-classified-projects-in-one-click-lca),
  [Internal verification](https://help.oneclicklca.com/en/articles/275657-internal-verification)
- soda4LCA and the Life Cycle Data Network: [Creating LCA Data Exchange Networks](https://www.academia.edu/69347158/Creating_LCA_Data_Exchange_Networks),
  [JRC LCDN handbook](https://publications.jrc.ec.europa.eu/repository/bitstream/JRC104371/lb-na-28251-en-n%20.pdf)
- Sphera: [LCA database software overview](https://www.environmental-expert.com/software/sphera-life-cycle-assessment-lca-database-software-833769)
  (naming only; collaboration details weren't publicly available)
