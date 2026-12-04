# Work Log

## 2026-10-11

- Organized ten documents into `docs/plans`, `docs/database`, `docs/history`,
  and `docs/guides`; named plans `plan_MM-DD_title.md` by original creation
  date. Added a documentation index and updated relative links. Recorded the
  successful preservation frontend deployment and browser smoke in the current
  roadmap and database stages. Tool configuration files remain in place.

- Removed six unused screenshots, four obsolete manual export packages, three
  generated conversion/validation reports, and the local import log. Added
  ignore rules for these ad hoc artifacts. Retained all automated import
  fixtures and export scripts; updated the historical cleanup item in the plan.

- Reviewed `docs/plans/plan_09-07_project-roadmap.md` and `docs/plans/plan_10-10_database-implementation-stages.md` against repository and PR metadata;
  corrected the stale proposed status and distinguished the completed
  relationship rollout from the preservation release. The user authorized
  direct main integration; fetched main also contains the maintainer-workflow
  revert. Frontend deployment verification remains pending. Historical
  reseeding instructions are not current rollout actions. No hosted database
  changes.
- Live built-frontend acceptance passed the actual conversion engine and
  Supabase for five formats, exact download hashes, refresh, ownership/immutability,
  all seven no-op/one-field saves, hidden-field deletion cancellation, stale-save
  rejection, missing-reference rejection, and interrupted-success response
  recovery without duplicate rows. Removed all temporary datasets, batches,
  original objects and test accounts; original 85 datasets still match backup.
- Repository main advanced to `fe974c0` with a maintainer-only main workflow.
  Incorporated that documentation without changing it; prepare this release
  on branch `codex/preserve-import-originals`, with review-ready PR #1:
  https://github.com/prism-lca/prism-dataset-manager/pull/1. No merge conflicts.
  Hosted DB
  migrations are live; Pages release awaits a maintainer merge.
- Validation: 36 frontend tests, lint and production build passed. Disposable
  PostgreSQL acceptance passed atomic archive/reference rollback, retries, RLS
  isolation and confirmed-source immutability; older import concurrency tests
  still pass. Anonymous frontend regression passed dependency-only reads.
- Implemented the first release of `docs/plans/plan_09-16_lossless-import-ui.md`: seven retained
  payload edit forms, optimistic concurrency, dynamic languages, full source
  file inventory/view/download, all-type preview and complete warning details.
  Added stored URI/timestamp and exchange/flow-property/unit comment display.
  Original files are distinct from converted exports/current JSON. Field-level
  engine mapping remains explicitly `unassessed`; the engine contract document
  is absent from main and the broader roadmap remains partially pending.
- Added private artifact/source tables, immutable owner-scoped Storage, and a
  six-argument atomic import RPC. Applied both new migrations after a full
  PostgreSQL 17 archive/roles backup at
  `/workspaces/tiangong-simple-backups/20261011-pre-lossless-import/`. Every
  pre-existing dataset field remained identical (85 records). A hosted cron job
  at 03:23 UTC removes only unconfirmed uploads older than 24 hours through the
  Storage API. Its server credentials are configured in private Vault; the
  genuine HTTP cleanup removed an expired fixture successfully.
- Added synthetic five-format fixtures via the real engine exporters, with
  unsupported entries, binary bytes, and long French source content. A TIDAS
  fixture exposed converter-valid missing owner references; confirmation now
  identifies unresolved references before uploading. No references are silently
  dropped. Fixed a jsonb key-order comparison that incorrectly rejected valid
  saved inventories. Existing import edits tolerate absent creation-only fields
  rather than requiring invented values.


- Released `728385b` to main; GitHub Pages run `38099896624` succeeded. Verified
  the deployed app at `https://prism-lca.github.io/prism-dataset-manager/` with
  anonymous lightweight-list/dependency-only-detail checks and the signed-in
  create/edit/import/live-REST smoke. Both passed without browser page errors;
  engine conversion alone was stubbed. Removed temporary production fixtures
  and finalized the staged plan as complete. Full backup is retained outside
  the repository at
  `/workspaces/tiangong-simple-backups/20261011-pre-dataset-references/`.
- After the user updated the management token, completed the production
  migration on PostgreSQL 17.6. With no available automatic backups, used a
  temporary CLI login and PostgreSQL 17 pg_dump/pg_dumpall to save a full
  logical database archive, role definitions (without passwords), and hashes
  outside the repository. Archive decoded successfully and includes Auth data.
  Removed the temporary login. All 85 datasets and the existing import batch
  preserved exactly; production read-only verification confirms 145 edges,
  payload consistency, RLS and RPC permissions.
- Built-frontend browser/live-REST smoke passed signed-in create/edit,
  pagination controls, import confirmation, source provenance, reference
  remapping/dependencies, protected deletion, user/anonymous isolation,
  rollback, and retries. Engine conversion was stubbed; auth/persistence were
  real. Removed all temporary users/data/batches and rechecked original
  catalog preservation. Frontend test/build/lint pass; release is next.
- Prepared Stage 4 with a fresh live read-only audit and restricted snapshot:
  85 datasets, 145 references, no issues, one import batch. Rehearsed migration
  on the snapshot locally and compared all original dataset columns and batches;
  all preserved. All local acceptance suites and transaction checks passed.
  Added read-only production verification SQL and documented the rollout gate.
  Current management token still returns HTTP 401; relationship table is absent
  from the REST schema cache (PGRST205). Full backup inspection, production
  migration, deployment, and signed-in browser acceptance remain pending.
- Completed Stage 3 local acceptance. Expanded graph checks for mixed-batch
  rollback, exact retry reports/no duplicate rows, cross-user reads/writes and
  batch reuse, and protected ownership/visibility. Added an independent-session
  Python/psql check: an invalid graph fails at actual COMMIT without persisting
  batch/data/edges; concurrent same-batch submissions produce one original
  report and one identical idempotent retry (one batch/two datasets/one edge).
  All SQL acceptance suites passed on a fresh PostgreSQL 15 database. Fixtures
  were rolled back or removed. Production and signed-in browser checks remain.
- Completed Stage 2 local acceptance in a fresh PostgreSQL 15 database. Added
  relationship-table checks for array/escaped paths, repeated targets, null
  free-text preservation, unique paths, indexed target lookup, metadata-edit
  stability, payload replacement, failed-edit rollback, deletion behavior, and
  denied browser writes. Seed migration produced 77 datasets/137 references.
  Stage 1, Stage 2, and existing graph integration checks all passed; fixture
  writes rolled back. No production writes or deployment.
- Completed Stage 1 local acceptance for `docs/plans/plan_10-10_database-implementation-stages.md`. Added transactional
  main-table checks for defaults, timestamps, document preservation, invalid
  names/payloads/types/schema versions, and immutable dataset identity/type.
- Rehearsed seed + both migrations in a new disposable PostgreSQL 15 database.
  Compared all original dataset columns before/after the October migration:
  all 77 seed rows were preserved. Main-table acceptance and existing reference
  integration checks passed. Updated the plan and local verification command.
- No production database writes or deployment. Current live data still needs
  its own backup/audit before rollout; full ILCD validation remains separate.

## 2026-10-10

- Implemented the shared-dataset/supporting-table design in
  `202610100001_dataset_references.sql`: derived reference rows, JSON Pointer
  paths, expected-type validation, owner/visibility checks, protected target
  deletion, automatic edit synchronization, and deferred atomic-import checks.
  Added timestamps/schema version, retained source IDs and explicit source
  versions, and a cycle-safe dependency RPC under invoker RLS.
- Catalog lists now fetch 50 summaries per page. Reference choices omit
  payloads. Process/Flow/Flow Property details load reachable dependencies,
  and export queries paginate beyond server row limits. Delete errors explain
  how to remove incoming references first.
- Added a read-only audit/snapshot script and local PostgreSQL bootstrap and
  integration checks. Audited the live catalog: 85 rows and 145 references,
  zero issues. Exported a permission-restricted catalog/import-batch snapshot
  outside the repository, rehearsed migration on its local copy, and verified
  every existing document and ownership field was preserved.
- Verified type checks, anonymous/public and two-user isolation, ordinary
  updates, protected deletes, rollback, retries, cycles, and dependency lookup
  in PostgreSQL 15. Build, lint, and 10 frontend tests pass. Fixed deferred
  trigger flushing in both the seed and its generator; post-migration reseeding
  passes as well.
- Live migration remains pending: the existing management token returned HTTP
  401 (invalid token). No production writes or frontend deployment performed.
  Updated `docs/plans/plan_10-10_database-implementation-stages.md` and README with the exact migration/rollout sequence.

## 2026-09-16
- Started `docs/plans/plan_09-16_multi-user-import.md` implementation without changing the live
  Supabase project. Added an additive migration that turns the existing
  `created_by` field into real ownership, adds public/private visibility,
  protects the 77-row public catalog from ordinary authenticated writes, and
  isolates private rows through RLS. Updated the reproducible seed and seed
  exporter to match.
- Added `import_batches` and an idempotent, `security invoker`
  `import_datasets(...)` RPC. It validates batch size/shape, allowed dataset
  types, UUID uniqueness, and every nested `refObjectId`; imports are one
  transaction and unresolved/inaccessible references roll the whole batch
  back.
- Confirmed the engine contract from the real `catie-import-feature` source:
  payload references use source entity IDs, while each preview row carries
  `temporary_id`, `source_id`, and normalized `id`. Added frontend preparation
  that allocates fresh UUIDs and rewrites all three aliases before calling the
  RPC, plus a Confirm Import UI, ownership labels, owner-only edit/delete
  actions, completion links, and sign-in return routing.
- Added Vitest and three focused reference-remapping tests. `npm test`, lint,
  build, and `git diff --check` pass. Also installed a local PostgreSQL 15 test
  instance and executed the complete seed+migration: anonymous and User B saw
  only 77 public rows, User A saw its 2 imported rows plus the 77 public rows,
  public deletion affected zero rows, duplicate submission was idempotent, and
  a deliberately dangling reference rolled back completely. No live database
  mutation or deployment was performed during the implementation pass.
- After the user supplied a scoped Supabase management token, audited the live
  project (exactly 77 unowned rows and none of the new schema yet), saved a
  permission-restricted 77-row backup under `/tmp`, and applied the migration
  through Supabase's official Management API. Post-migration audit confirmed
  77/77 rows are unowned public data, zero import batches, both new columns,
  the ownership constraint, four dataset RLS policies, a `security invoker`
  RPC executable by `authenticated` but not `anon`, and no anonymous access to
  import batches. REST verification returned all 77 public rows to anonymous
  readers and rejected anonymous RPC access with HTTP 401.
- Committed the feature as `3fbdd56`, pushed `main`, and watched GitHub Pages
  deployment run `35042911958` complete successfully. Verified the production
  root and new JavaScript asset return HTTP 200 and contain the Confirm Import
  and My Data UI. A real signed-in package confirmation remains the final
  user-level smoke test.

## 2026-09-15
- User shared `PRISM_FRONTEND_IMPORT_PLAN.md` from `calvinw/life-cycle-assessment-mcp` (branch `catie-import-feature`) — a handoff doc for a deployed, stateless `POST /api/interchange/import/openlca` engine endpoint that converts an openLCA JSON-LD ZIP into PRISM-shaped datasets. This supersedes the browser-side EcoSpold-parsing approach sketched in `docs/plans/plan_09-13_import-feature.md`/`docs/plans/plan_09-14_engine-import-export.md` (neither had been started) for the openLCA format specifically — the engine now does the conversion, not the browser.
- Confirmed via a CORS preflight that the live engine (`https://lca-mcp.mathplosion.com`) already allows this app's origin. Implemented the doc's suggested steps F1-F3 (prove round-trip, show summary, load into a temporary in-browser workspace and view a Model read-only) — **skipped F4** ("wire into the existing calculation flow") per user decision, since this app has no calculation engine to wire into yet (would need to call the `lca_new` MCP in a future feature).
- New: `src/lib/openlca-import.ts` (isolates the fetch call — raw file body, not multipart, per the doc's explicit caveat that this may change later) and `src/pages/ImportOpenLca.tsx` (file picker, summary/warnings/errors, per-type preview tables, all React state only — nothing written to Supabase). Reachable via a new "Tools → Import" sidebar entry at `/import`, no sign-in gate (the endpoint is intentionally public).
- Edited `src/pages/ModelDetail.tsx` to accept an optional `dataset` prop so it can render an in-memory imported Model directly, bypassing its normal Supabase `getDataset(id)` fetch — the "Back to Models" link is hidden in that mode since the record isn't a real route. This is the only existing Detail component touched; the plan deliberately doesn't extend read-only viewing to the other 6 types.
- Verified end-to-end with a Playwright driver against the real dev server (mocking the engine's fetch response, since no real openLCA ZIP fixture is available): sidebar entry, no-auth navigation, summary/warnings/errors rendering, per-type tables, clicking into an imported Model rendering through the real `ModelDetail` tabs, and the `422 PACKAGE_TOO_LARGE` error path all confirmed working with zero unexpected console errors. `npm run build` (tsc + vite) and `npm run lint` both clean. Pushed to `origin/main`; GitHub Actions deploy succeeded, confirmed live at `catiehe.github.io/tiangong-simple/import`.
- **Real bug found and fixed same day** (caught by another session reviewing the actual backend source, `lca_core/interchange/openlca.py` on `catie-import-feature`, not by my own test — my mock had used plain strings): `ImportOpenLca.tsx` rendered `result.warnings`/`result.errors` as if they were `string[]`, but the engine's real `_warning()` (line 947 of that file) returns `{code, message, details}` objects — React would crash with "Objects are not valid as a React child" on the very first real import, since any unsupported openLCA entity type (Impact Methods, Currencies, Parameters, etc.) produces at least one warning. Fixed the `ImportIssue` type in `src/lib/openlca-import.ts` and both render sites to use `w.message`/`w.code`; re-verified with a Playwright mock using the real object shape — no crash, message and code both render. Re-pushed and redeployed.

## 2026-09-14
- Rebuilt `supabase/seed.sql` from the live 77-row Supabase dataset (10 models, 18 processes, 31 flows, 4 flow properties, 4 unit groups, and 10 sources). The seed now upserts the live snapshot and removes only the 40 obsolete fixed-id sample rows from the previous 58-row seed.
- Added `scripts/export_seed.py` so the checked-in SQL snapshot can be regenerated deterministically from `.env` after future intentional live-data changes.
- Closed Phase 6 without further Model page work: the user confirmed screenshot-level Model synchronization is not required.
- Extended `scripts/export_tidas.py` to add the 10 PRISM graphs as official-schema TIDAS `lifecyclemodels` after the EcoSpold conversion. Generated both a complete 59-record package and a 10-model-only package for accounts that already imported the earlier 49 flow/process records; official `tidas-tools` validation reports zero issues.

## 2026-09-07
- Reviewed [tiangong-lca-next](https://github.com/linancn/tiangong-lca-next) to understand the source platform (UmiJS + Ant Design Pro + Supabase LCA authoring tool).
- Reviewed [calvinw/product-graph-editor](https://github.com/calvinw/product-graph-editor) as the stack to copy: React 19 + Vite 6 + TS + Tailwind v4 + shadcn/ui + GitHub Actions Pages deploy.
- Wrote `docs/plans/plan_09-07_project-roadmap.md`: simplified TianGong LCA clone in this repo, GitHub Pages + Supabase, collapsible grouped sidebar (from a screenshot of the real app), `processes` table with mock dataset fallback, magic-link auth for writes.
- No app code scaffolded yet — next step is step 1 in `docs/plans/plan_09-07_project-roadmap.md` (Vite/React/Tailwind/shadcn scaffold).
- Scope change: sidebar trimmed to a single "Open Data" group (dropped "My Data" for now), but expanded to all 7 items from the screenshot (Models, Processes, Flows, Flow Properties, Unit Groups, Sources, Contacts). Data model switched from a `processes`-only table to one generic `datasets` table (`type` + `payload` jsonb) so all 7 types share one list/detail/form implementation instead of 7 bespoke schemas.
- Completed plan.md build-order steps 1-4: scaffolded Vite + React 19 + TS + Tailwind v4 (`vite.config.ts` with `base: "./"`, `@/*` path alias); added shadcn/ui via `npx shadcn@latest init --template vite --base radix --preset nova` (this pulled in shadcn's newer 3.0-style CLI — components import `cn` from the `cn` npm package and `Slot`/etc. from the combined `radix-ui` package rather than the older per-primitive `@radix-ui/react-*` + local `lib/utils.ts` pattern; kept as generated, differs slightly from product-graph-editor's older shadcn version) plus sidebar/table/card/button/input/label/dialog/separator/sheet/skeleton/tooltip; built `AppSidebar` (7 Open Data items with lucide icons, active-state highlighting via route params) and router shell in `App.tsx` (react-router-dom, added since product-graph-editor doesn't need routing but this app does); added `src/mock/datasets.json` (7 rows, one per type) and generic `DatasetList`/`DatasetDetail` pages reading from it via `src/lib/datasets.ts` (async signatures already, so swapping in Supabase at step 5 won't reshape callers). `npx tsc -b`, `npm run build`, and `npm run lint` all pass clean; dev server verified serving via curl (no Chrome extension connected this session to visually confirm the rendered UI — worth a manual look).
- Completed plan.md build-order step 5: added `@supabase/supabase-js`, `src/lib/supabase.ts` (client is `null` when `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` aren't set), `.env.example`, and `src/vite-env.d.ts` for `import.meta.env` typing. `listDatasets`/`getDataset` in `src/lib/datasets.ts` now query Supabase's `datasets` table when the client exists, else fall back to the mock JSON. Verified both paths at build time: with no env vars, Vite inlines `import.meta.env.VITE_*` as `undefined`, so Rollup statically proves the Supabase branch dead and tree-shakes all of `@supabase/supabase-js` out (bundle stays 366kB); with env vars set, `createClient` is included (593kB). `tsc`, `vite build`, and lint all pass clean in both configurations; dev server re-verified serving via curl.
- Completed plan.md build-order step 6: `src/state/session.ts` (zustand store, subscribes to `supabase.auth.onAuthStateChange`, `initialized: true` immediately when Supabase isn't configured), `src/pages/SignIn.tsx` (magic-link form via `signInWithOtp`, shows a "Supabase not configured" message when the client is null instead of a broken form), `/sign-in` route in `App.tsx`, and a sidebar footer account area in `app-sidebar.tsx` (email + sign-out when signed in, "Sign in" link otherwise). `tsc`/`build`/`lint` all pass clean; dev server re-verified serving `/`, `/sign-in`, `/open-data/process`, and a detail route via curl. Not able to exercise the actual magic-link email round-trip in this session (no real Supabase project wired up yet) — only the code paths and the unconfigured fallback state are verified.
- Completed plan.md build-order step 7: `createDataset` added to `src/lib/datasets.ts` (throws if Supabase isn't configured — there's no mock-write path since the mock JSON is a static import); `src/pages/DatasetForm.tsx` on `/open-data/:type/new` — redirects to `/sign-in` if no session, redirects to the type's list if the type is invalid, shows a "Supabase not configured" message in place of the form otherwise, and includes a dynamic add/remove key-value row editor for `payload`. Added an "Add" button to `DatasetList.tsx`'s header (auth gate lives on the form route itself, not the list, so the button is always shown). `tsc`/`build`/`lint` pass clean; curl-verified the new route serves.
- Completed plan.md build-order steps 8-9: `supabase/seed.sql` (DDL + RLS policies + the same 7 sample rows as `src/mock/datasets.json`, idempotent via `if not exists`/`on conflict do nothing` so it's safe to re-run) and `.github/workflows/deploy.yml` (build on push to `main`, deploy `dist/` to GitHub Pages, reads `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` from repo secrets at build time). Not run against a real Supabase project or GitHub remote — only syntax-checked (YAML parses; SQL reviewed by hand, not executed against Postgres).
- **plan.md build order (steps 1-9) is now fully implemented.**
- Completed step 10: added a "TianGong LCA — Simple" section to `README.md` (the file was previously all dev-container-template docs, unrelated to the app) covering local dev, connecting Supabase (run `seed.sql`, fill in `.env` from `.env.example`), and deploying to GitHub Pages (add the two `VITE_SUPABASE_*` repo secrets, set Pages source to GitHub Actions).
- **All 10 build-order steps in plan.md are done.** What's left is purely real-world setup only the user can do: create a Supabase project, run `seed.sql` against it, add `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` as GitHub Actions repo secrets, enable Pages. Until that's done the app runs entirely on mock data with sign-in/add disabled, which is expected behavior, not a bug.
- User set up their Supabase project and ran `seed.sql` themselves; I wrote `.env` from the URL/publishable key they pasted and confirmed via a direct REST call that all 7 seed rows are live. Hit two real bugs surfaced by actually running the app in a browser (first time this project has been opened in one) — both fixed:
  1. `vite.config.ts` had no `server.allowedHosts`, so Vite's dev-server host check 403'd every request through the Codespaces `*.app.github.dev` forwarded URL ("Blocked request... not allowed"). Fixed by adding `server: { allowedHosts: [".app.github.dev"] }`.
  2. Real bug, not an environment quirk: `AppSidebar`'s `SidebarMenuButton` tooltips throw `Tooltip must be used within TooltipProvider` at render time (shadcn's sidebar block relies on `Tooltip`/`TooltipTrigger`/`TooltipContent` internally but doesn't provide `TooltipProvider` itself — the CLI prints a reminder to wrap the app in one on `shadcn add tooltip`, which got missed during scaffolding). This crashed the whole React tree on mount → blank white page with an empty `<body>`. Fixed by wrapping `App.tsx`'s tree in `<TooltipProvider>`. **Lesson: shadcn's sidebar-with-tooltips pattern needs `TooltipProvider` at the app root — check for this reminder whenever `shadcn add sidebar`/`tooltip` runs.** User confirmed the app now renders correctly (sidebar + data visible) in the Codespaces-forwarded browser tab.
- Rebranded the app's UI-facing name from "TianGong LCA — Simple" to **PRISM LCA**: `index.html` `<title>`, the header text in `App.tsx`, the sidebar header in `app-sidebar.tsx`, and the README/plan.md headings. Left the `tiangong-lca-next` GitHub link and its description alone everywhere (that's the actual external repo this app's UX is modeled on, not our own branding) — only did not touch older WORKLOG entries below, which describe history as it was at the time. `tsc`/`build`/`lint` all pass clean.
- Committed and pushed all app code to `origin/main` (`github.com/catiehe/tiangong-simple`, commit `5461619`) — it had never actually been committed before this point, only present locally in the Codespace (all prior "done" steps were verified locally only). Added `*.tsbuildinfo` to `.gitignore` before committing. Left `.skillshare/skills/*` and the two root-level screenshots untracked (unrelated to this app).
- User added the two `VITE_SUPABASE_*` GitHub Actions secrets and set Pages source to GitHub Actions. The first deploy run (triggered by the app-code push above) failed at `configure-pages` because Pages wasn't set to build via Actions yet at that point — expected, not a code bug. After the user fixed the Pages setting, pushed a follow-up commit to retrigger the workflow (`gh` token here doesn't have `workflow_dispatch` permission, so a push was the way to retrigger); that run succeeded end to end. **Live at https://catiehe.github.io/tiangong-simple/**, confirmed via curl (200, `<title>PRISM LCA</title>`). This closes out plan.md's build order entirely — scaffolded, connected to a real Supabase project, and deployed.

## 2026-09-08
- Wrote `plan-0908.md`: two follow-up workstreams on top of the completed plan.md — (1) actually verify magic-link auth end to end (never round-tripped with a real inbox click before), (2) replace the placeholder 1-row-per-type mock dataset with a richer, cross-referenced one. Reviewed `catiehe/database-engine` (the real Supabase schema behind `tiangong-lca-next`: one table per data type, each storing a full ILCD-format document in a `json jsonb` column, plus review/versioning/embedding columns across 280+ migrations) to confirm plan.md's original call was right — that schema is deliberately out of scope; PRISM LCA keeps its single generic `datasets` table, borrowing only naming/content conventions from the real repos for richer mock rows, not their schema.
- Completed plan-0908.md part 1 (magic-link auth) build-order item (b): fixed a real bug in `SignIn.tsx` — `emailRedirectTo: window.location.origin` resolved to `https://catiehe.github.io` on the deployed site, dropping the `/tiangong-simple/` base path from `vite.config.ts`'s `base: "./"`, which would have landed a clicked magic link on a GitHub 404 instead of the app. Fixed to `window.location.origin + import.meta.env.BASE_URL`. `tsc`/`build`/`lint` all pass clean.
- User did the two dashboard-only/inbox-only steps themselves: set Supabase Auth Site URL to the GitHub Pages URL and added it (+ the Codespaces forwarded host) to Redirect URLs, then sent and clicked a real magic link. **Confirmed working end to end** — plan-0908.md part 1 is done. Part 2 (richer mock dataset) is next.
- Completed plan-0908.md part 2 steps (a)-(c): replaced the 7-row placeholder mock dataset with 22 cross-referenced rows in ecoinvent/ILCD naming style (4 processes, 5 flows they reference by name in `exchanges`, 3 flow properties, 2 unit groups, 3 sources, 3 contacts, 2 models tying processes together) in both `src/mock/datasets.json` and `supabase/seed.sql`, keeping ids identical between the two files (cross-checked with a script) and the same flat `payload` jsonb shape (no schema change). Changed `seed.sql`'s `on conflict (id) do nothing` to `do update set ...` so re-running it against the already-seeded live project replaces the old placeholder rows instead of leaving them stranded. `tsc`/`build`/`lint` pass clean; dev server smoke-tested via curl on `/` and `/open-data/process` (200s). Not yet run against the live Supabase project — no CLI/service-role key available in this environment, and RLS only allows authenticated inserts, so step (d) (running the updated seed.sql) and (e) (reloading the deployed site to confirm) are next, and only the user can do (d).
- User asked for "more" mock data, and after clarifying they meant more rows (not more sidebar sections or CRUD features), expanded from 22 to 40 rows: added a full cotton t-shirt production chain (fiber -> weaving -> dyeing -> sewing -> transport, 4 new processes + 7 new flows including a proper `Cotton fiber, raw` product flow that was missing before — the original cotton process had no product output flow at all), 2 new flow properties (Transport service, Volume) with 2 new backing unit groups, 1 new source and 1 new contact (Textile Exchange), and a 3rd model ("Cotton T-Shirt Life Cycle") tying the new chain together. Also fixed a data-quality gap while expanding: Water/Wastewater flows previously declared `reference_flow_property: "Mass"` while their exchange units were volume (L) — switched them to the new Volume flow property for consistency. Wrote `supabase/seed.sql` programmatically from `src/mock/datasets.json` via a one-off Python script (not committed) to guarantee byte-for-byte id/content parity between the two files rather than hand-transcribing 40 rows twice; verified with a script that every cross-reference resolves (every exchange's flow name exists as a `flow` row, every flow's `reference_flow_property` exists as a `flow_property` row, every flow_property's `unit_group` exists, every model's process list resolves, every process's `source` resolves) and that all 40 ids match exactly between the JSON and SQL files. `tsc`/`build`/`lint` pass clean; dev server smoke-tested via curl on `/`, `/open-data/process`, `/open-data/flow` (200s). Still needs the user to run the updated `seed.sql` against the live project and reload the deployed site to confirm.
- Checked the live Supabase project via a direct REST call (using the anon key already in `.env`) to see whether step (d) had happened yet — it hadn't: the `datasets` table still has exactly 7 rows (the original placeholder set), not the 40-row set from `seed.sql`. This is expected and matches the plan (RLS only allows authenticated inserts, so it can't be run from here) — still blocked on the user running `seed.sql` in the Supabase SQL editor.
- Implemented plan-0908.md's part 1, stretch item (d): GitHub Pages has no server-side rewrite, so `BrowserRouter` would 404 on a hard refresh or direct link to any non-root route (e.g. `/open-data/process`). Fixed by changing `package.json`'s `build` script to `tsc -b && vite build && cp dist/index.html dist/404.html` — GitHub's Pages server falls back to serving `404.html` for any unmatched path, which is `index.html`'s content, so `BrowserRouter` then handles the route client-side. No workflow change needed since `deploy.yml` already runs `npm run build` and uploads all of `dist/`. `tsc`/`build`/`lint` pass clean; confirmed `dist/404.html` is produced and identical to `dist/index.html`.
- **plan-0908.md is now fully done on this end.** Part 1 (magic-link auth) is fully verified working by the user, including the stretch 404.html fix. Part 2 (richer mock dataset) has steps (a)-(c) done and committed; steps (d) (run `seed.sql` against the live project) and (e) (reload the deployed site to confirm) are the only things left, and both require the user — no DB credentials beyond the anon key are available here, and RLS blocks anon inserts.
- User ran the updated `seed.sql` in the Supabase SQL editor (plan-0908.md step 2d). Verified via a direct REST call that the live `datasets` table now has all 40 rows matching `seed.sql` (8 process, 12 flow, 5 flow_property, 4 unit_group, 4 source, 4 contact, 3 model), replacing the original 7 placeholder rows. **`plan-0908.md` is now fully complete** — the only thing left is the user visually reloading https://catiehe.github.io/tiangong-simple/ and clicking through the sidebar to eyeball the richer data (step 2e), which can't be verified from here (REST confirms the rows exist in Postgres, not that the client-side Supabase-JS fetch renders correctly in a browser).

## 2026-09-11
- User shared a screenshot of the real TianGong app's "View process" modal (`lca.tiangong.earth`) and asked to match its exact structure — the full ILCD (International Life Cycle Data) format, not the flat/simplified schema this clone had used since plan.md. Researched the real source (`linancn/tiangong-lca-next`'s `*_schema.json`/`demo.json`/form components for all 6 requested types — Process, Flow, Flow Property, Unit Group, Source, Contact) via a forked agent; findings written to a scratchpad summary (not committed — session-local). Confirmed: every type shares a multi-language `{lang, text}` pattern, a `{refObjectId, type, shortDescription}` cross-dataset reference pattern, and common admin metadata; Process has 7 tabs (screenshot matches exactly).
- User chose to scope this to Process only for now (extending to the other 5 types later), and to skip the two large computed/workflow-output sections (LCIA Results, the Validation review record) rather than build full form UI for those.
- Implemented a practical-subset ILCD-lite schema for Process in `src/lib/ilcd.ts` (`LangText`, `DatasetRef`, `ProcessDataSet` covering processInformation/modellingAndValidation/administrativeInformation/exchanges, plus a `toProcessDataSet` normalizer that defensively coerces partial/legacy payloads instead of crashing). Added two reusable field components, `src/components/ilcd/lang-text-field.tsx` (parallel English/简体中文 inputs) and `dataset-ref-field.tsx` (a `<Select>` populated from `listDatasets()` of the target type, showing "(not found)" for an unresolved reference rather than crashing). Added shadcn `tabs`/`textarea`/`select` primitives via the CLI (no new npm deps — this project's shadcn setup already has the underlying `radix-ui` package).
- Built `src/pages/ProcessForm.tsx` and `src/pages/ProcessDetail.tsx` — a 5-tab editor/viewer (Process information, Modelling and validation, Administrative information, Inputs and Outputs, Compliance declarations) matching the real app's tab layout minus the two skipped sections. `DatasetForm.tsx`/`DatasetDetail.tsx` now dispatch to these for `type === "process"` and dropped their old process-specific branches entirely (Flow/Flow Property/Unit Group/Source/Contact/Model still use the original generic flat key-value editor, unchanged).
- Migrated all 26 existing process rows in `src/mock/datasets.json` (and regenerated the corresponding block of `supabase/seed.sql` from it via a one-off script) from the old flat `{unit, reference_amount, source, exchanges: [{direction, flow, amount, unit}]}` shape into the new ILCD-lite shape. The heuristic used: split each process's old pipe-separated display name into baseName/treatmentStandardsRoutes/mixAndLocationTypes; extract `{LOC}` as geography.location; the first `output`-direction exchange in original order becomes the quantitative reference flow (verified this convention held for every row); each exchange's flow name and each process's source name were matched against the real Flow/Source mock records by exact name where possible. Of the 26 processes, the original 8 (ids `22222222-...`) fully resolved against real Flow/Source records; the 18 newer lca-mcp-imported processes mostly reference flows/sources that were never seeded as their own records (expected — they were pulled directly from external product graphs) — these are preserved as free-text `shortDescription` with `refObjectId: null`, shown as-is rather than fabricating fake foreign keys.
- Verified with a headless-Chromium (Playwright) smoke test against the dev server: process list, the new tabbed detail view (including the starred reference-flow row in Inputs and Outputs), and the new tabbed edit form all render without console/page errors when run against the mock-data fallback (Supabase env vars unset). Also caught and fixed a real bug this way: `toProcessDataSet` was passing `exchanges` through unnormalized, so any exchange missing the new `referenceToFlowDataSet` field crashed the whole page (blank white screen, same failure class as the earlier `TooltipProvider` incident) — now each exchange is defensively coerced with fallbacks.
- **Important, not yet done:** this is a breaking payload-shape change for `process` rows. The live Supabase project still has the OLD flat exchange shape (confirmed by pointing the dev server at the real `.env` credentials during testing — process detail/edit pages render mostly blank against it, exactly as expected pre-reseed). The user needs to re-run the updated `supabase/seed.sql` in the Supabase SQL editor before the live site's Processes will show correctly; until then the deployed site's process pages will look empty/broken while list pages for the other 6 types are unaffected. `tsc`/`build`/`lint` all pass clean.
- Found and fixed a real bug the user hit ("refresh gives 404" on a process detail/edit page on the live site): `<BrowserRouter>` had no `basename` and `vite.config.ts` used a relative `base: "./"`, so in-app navigation produced URLs missing the `/tiangong-simple/` prefix — a refresh on that URL hit a genuinely undeployed path on `catiehe.github.io` root, a real 404 (not our SPA `404.html` fallback). Fixed by changing `base` to the absolute `/tiangong-simple/` and adding `basename={import.meta.env.BASE_URL}` to `BrowserRouter`. Reproduced the bug and verified the fix with a headless-Chromium script (click through to a nested route, then hard-reload that exact URL) both locally (`vite preview`) and against the live site after deploying.
- Rewrote `docs/plans/plan_09-07_project-roadmap.md` to merge `docs/plans/plan_09-07_project-roadmap.md` (2026-09-07) + `plan-0908.md` (2026-09-08) + the 2026-09-11 ILCD work into one dated, status-marked plan document, per the user's request; `plan-0908.md` removed. Added forward-looking Phase 2 (Flow/Flow Property/Unit Group/Source/Contact ILCD formats), Phase 3 (Model: external link button to `calvinw/product-graph-editor`, Model Edit, Model's own future ILCD format), and Phase 4 (extend the lca-mcp MCP import already used for the 18 processes to the other types) sections, per the user's explicit next-steps request. Execution order: Phase 2 → 3 → 4.
- Completed Phase 2: rebuilt Flow, Flow Property, Unit Group, Source, and Contact on the same ILCD-lite pattern as Process, built simplest-to-most-complex (Contact → Source → Unit Group → Flow Property → Flow). Extracted `LangRow` (previously inline in `ProcessDetail.tsx`) into `src/components/ilcd/lang-row.tsx` for reuse across all 6 detail pages. Added a `SharedAdministrativeInformation` type + per-type normalizers to `src/lib/ilcd.ts` for the admin-metadata fields common to these 5 types (Process alone has the extra commissioner/dataGenerator/copyright/licenseType fields). Migrated all 29 existing mock/seed rows for these types; cross-references resolved cleanly (all flow→flow-property and flow-property→unit-group links resolved; the one source with no matching contact — ISO 14040:2006 — correctly left as free text). While regenerating `seed.sql`, discovered the file had been emptied on disk (from the user's IDE tab, not by me) — restored via `git checkout` before regenerating. Verified via a headless-Chromium smoke test (list+detail for all 5 types against mock data, zero errors; edit-form rendering verified against a real Supabase-configured build with the session gate temporarily bypassed for the test, then reverted) — `tsc`/`build`/`lint` all pass clean. **Same outstanding action as Phase 1: the live Supabase project needs `supabase/seed.sql` re-run** for these 5 types (and the earlier base-path fix + Process reseed are already confirmed live). Phase 3 (Model) is next.
- Started Phase 3 (Model): added a "Product Graph Editor" button on the Models list page (`DatasetList.tsx`, only for `type === "model"`) linking to https://github.com/calvinw/product-graph-editor in a new tab. Checked whether Model needed a new Edit view (as the user asked for) and found it already worked — `/open-data/model/:id/edit` was already reachable through the pre-existing generic `DatasetForm` (Models never got a specialized form in Phases 1-2), confirmed via a headless-Chromium test. No new Edit code was needed, just verification. `tsc`/`build`/`lint` pass clean. Model's own ILCD-like format (item 3 of Phase 3) is still not started — needs its own schema-research pass since a "Life Cycle Model" is structurally a process graph, not a flat document like the other 6 types.
- Moved the Product Graph Editor link (per user request) from a single header button to a per-row action icon on the Models list, and pointed it at the deployed app (calvinw.github.io/product-graph-editor/) instead of the source repo.
- Completed Phase 3 item 3 (Model's own ILCD format), closing out Phase 3 entirely. Researched the real "Life Cycle Model" (`lifeCycleModelDataSet`) structure via a research fork, scoped to the document shape only (not the real app's X6Graph visual flowchart editor or its matrix-solving calculation engine — both explicitly out of scope). Key finding: `technology.processes.processInstance[]` is the graph — each instance references a real Process dataset via the same `DatasetRef` pattern used everywhere else, plus a `multiplicationFactor`; connections are declared only from the output side; the model's reference output is a plain id pointing at one instance, exactly analogous to Process's reference flow. name/classification/generalComment and the admin block reuse Process's exact shape rather than the 5-type shared minimal admin. Built `ModelDataSet` in `src/lib/ilcd.ts` (reusing `ProcessDataSet["administrativeInformation"]` via a type alias) with a 4-tab `ModelForm.tsx`/`ModelDetail.tsx` pair, modeling the graph as a flat instance table + a simple from/to connections table instead of a drag-and-drop editor. Simplified `DatasetForm.tsx`/`DatasetDetail.tsx` into pure type-dispatchers now that all 7 sidebar types have dedicated pages — deleted the old generic flat key-value editor entirely, it's fully dead code now. Migrated all 3 existing Model rows (each a linear process chain) into instance+connection lists; every process reference resolved cleanly against real Process records. Verified via headless-Chromium — `tsc`/`build`/`lint` all pass clean. **Same outstanding action as before: re-run `supabase/seed.sql` against the live project** for Model's new shape. **This closes out the full 7-type ILCD rebuild (Phases 1-3).** Phase 4 (MCP-driven data import) is next.

## 2026-09-12

- User asked to delete "fake data" and keep only data traceable to the `lca_new` MCP's `list_product_graphs`. Clarified scope via a couple of rounds of questions (which surfaces, whether to keep the 3 non-MCP models, backup or not) before touching the live database. Inspected `supabase/seed.sql`: of the 58 rows, only 18 `process` rows were actually derived from `list_product_graphs` (copied in a prior, undocumented session — see 2026-09-10 note above); the other 40 (3 models, 8 non-MCP processes, all 12 flows/5 flow_properties/4 unit_groups/4 sources/4 contacts) were the hand-authored 2026-09-08 mock dataset.
- User added a `SUPABASE_SERVICE_ROLE_KEY` to `.env` (gitignored) so writes could go straight to the live table via REST, bypassing RLS — first verified the key worked with a row-count check before using it. Deleted the 40 non-MCP rows via a single REST `DELETE ... id=not.in.(...)`, leaving exactly the 18 real processes; confirmed the resulting row count and type breakdown by re-querying.
- **Phase 4** (repopulate the other 6 types from real MCP data — ahead of the mapping heuristic Phase 4 originally sketched, since by this point the source was `list_product_graphs`'s own 10 bundled graphs, not Brightway/`query_lca_database`): generated and inserted 4 unit groups (mass/volume/items/transport service), 4 flow properties, 31 flows (every distinct emission/resource/intermediate/background-input name across all 10 graphs, cross-checked against the live processes' actual exchange `shortDescription`s so nothing was invented), 10 sources (one per graph, citing `lca-mcp.mathplosion.com` + its LCIA method), and 10 models (one Life Cycle Model per graph, e.g. Jacket's 5-instance P0→P1→P2→P4/P3→P4 chain, using each graph's own `goal` text). Then PATCHed all 18 process rows so their exchange/source `refObjectId`s point at the new real records instead of staying `null` — this is what resolved the dangling free-text references flagged in the Phase 1/2 notes above. Verified end-to-end: 77 total rows, 0 dangling refs. **`supabase/seed.sql` was not updated to match — flagged to the user as outstanding, still true as of this writing.**
- Removed the now-fully-dead mock-data fallback: `src/mock/datasets.json` deleted, `src/lib/datasets.ts`'s `listDatasets`/`getDataset` now always hit Supabase and throw a clear "Supabase is not configured" error instead of silently falling back (every real deploy of this app — local `.env` and GitHub Actions — has Supabase configured, so the fallback was unreachable dead code, not a safety net). Updated `README.md`'s setup section accordingly. `tsc` clean.
- **New, off the original roadmap** — user asked to convert a product graph into `.zolca` (openLCA's native JSON-LD zip format), then redirected mid-task to EcoSpold once they clarified they meant a real interchange format, not an openLCA-specific one. Researched the real `EcoSpold02.xsd` schema (fetched from `brightway-lca/pyecospold`'s `schemas/v2/` — the actual XSD files, not secondhand docs) and built `scripts/export_ecospold.py`, converting any Model into schema-valid EcoSpold v2 XML: validated all 10 bundled graphs against the real XSD with `lxml` in an isolated venv (0 errors after one fix — a missing required `macroEconomicScenario` element). Process-to-process links for multi-process graphs (Jacket, Cotton Fiber, Polyester T-shirt, Wool Yarn) use EcoSpold's `activityLinkId` attribute; manually verified against the Jacket 5-process chain that every input correctly links to its actual supplying process. Committed to the repo (`scripts/export_ecospold.py`, `scripts/requirements.txt`... actually requirements.txt came slightly later, see below).
- **Phase 5 begins** — user asked to convert the same data into a **TIDAS** package for the real TianGong platform, referencing `tiangong-lca/platform`. Found the real toolchain: `tidas-tools` on PyPI (official `tiangong-lca` package, console scripts `tidas-import`/`tidas-validate`, not the unified `tidas import`/`tidas validate` the user had originally pasted from docs — used the real flags). Ran the full pipeline by hand first (`tidas-import --from-format ecospold2 --target tidas` → `tidas-validate` → zip the `tidas/` folder contents at zip root, per TianGong's own upload instructions) — 0 errors, 0 warnings.
- User attempted the upload on `lca.tiangong.earth` three times, each a real failure traced to root cause via the platform's own Task Center + downloaded import-report JSON (no API access available, so screenshots and report files were the only diagnostic channel):
  1. **"the package does not contain any supported TIDAS datasets."** Pulled the actual Rust source of `tiangong-lca/worker`'s import handler (`crates/solver-worker/src/package_execution.rs`, found via GitHub code search on the exact error string) and found `parse_root_from_package_file_path` requires `<table>/<uuid>_<version>.json` — plain `tidas-tools` output has no version suffix, so every one of 60 files was silently skipped.
  2. After fixing filenames: `USER_DATA_CONFLICT`, `imported_count: 0` despite all 60 records parsing correctly this time. The platform rejects the **entire** package if even one record conflicts with existing data (not a partial import) — 2 of the 60 (a generic unitgroup + flowproperty that `tidas-tools`' EcoSpold2 adapter always emits identically, unrelated to our actual product-graph content) already existed under the user's account.
  3. Confirmed the fix worked (real Input/Output data visible on the live site — screenshot showed "Crude oil" input / "Polyester fiber" + "Carbon dioxide" outputs matching Supabase exactly) but the user then pointed out the fake ISIC classification and reset `00.00.001` version numbers TianGong displayed didn't match this app's own UI for the same data — root-caused to EcoSpold2 itself lacking those fields, not a real data bug (see Phase 6 below, which grew out of this comparison).
- Wrote `scripts/export_tidas.py` (the one-shot pipeline) and `scripts/requirements.txt` (pins `tidas-tools`), then hardened both fixes from the failures above directly into the tool rather than leaving them as one-off manual steps: a post-validation rename pass for the filename convention, `contacts`/`sources`/`unitgroups`/`flowproperties` excluded from the package **by default** (`--include-reference-data` opts back in), and a `--repair-from-report <report.json>` mode that strips whatever a downloaded TianGong report flags and rewrites the zip automatically. Verified `--repair-from-report` against the user's actual first conflict report (60 → 55 records, matching the manual fix exactly) and the new default-exclusion path (60 → 49, processes+flows only) end to end via the real `tidas-import`/`tidas-validate` pipeline. **Phase 5 done** — confirmed working: user's next upload attempt showed `Completed`, real process data visible and matching Supabase.
- **Phase 6 begins**, prompted directly by the classification/version mismatch noticed above — user wants this app's own UI to match the real TianGong platform's UI, not just its data schema. Fetched TianGong's real frontend source (`tiangong-lca/platform`'s `src/locales/en-US/pages_*.ts`) to get exact tab names/counts for types without a screenshot yet, then had the user screenshot the real Process/Flow/Flow Property detail views for direct pixel-level comparison. Installed a headless Chromium (`npx playwright install chromium --with-deps`) this session for verification, since neither `chromium-cli` nor an existing Playwright install were available — a small custom driver script was needed (documented here per the `run` skill's guidance to flag when the fallback path needs setup). Caught and fixed a bug in the driver itself along the way: this app uses `BrowserRouter` (real paths), not hash routing — a `#/...` test URL silently fell through to the default route instead of erroring, which the Process check happened to survive by coincidence (both default to the same page) but the Flow check did not.
  - **Process**: added the missing LCIA Results and Validation tabs (honest empty states, consistent with the original Phase 1 decision not to build a real calculation engine) so the tab count matches TianGong's 7 instead of stopping at 5; split Inputs/Outputs into separate Input/Output tables with TianGong's full column set (Flow type, Classification, Version, Reference unit, Data derivation type/status, Quantitative reference, Review type), resolved live via each exchange's flow → flow property → unit group chain.
  - **Flow**: TianGong has a dedicated 4th "Flow property" tab, separate from "Modelling and validation" with different columns than what this app had folded into that tab — split it out to match.
  - **Flow Property**: tabs already matched; fixed a label typo and added the actual resolved reference-unit name next to the unit group link (TianGong shows both; this app only showed the group).
  - **Unit Group / Source / Contact / Model**: tab names/counts confirmed to already match TianGong's real locale strings, but not yet checked against an actual screenshot — left as the explicit not-done item rather than assumed correct.
  Each of the three completed pages verified with a headless-Chromium screenshot against live Supabase data, zero console errors. All committed as separate commits. `docs/plans/plan_09-07_project-roadmap.md` rewritten to record Phases 4-6 (previously not detailed there) and an explicit outstanding-items list, per the user's request to keep the plan document current.

## 2026-09-13

- User asked about feasibility of adding an import feature (JSON + EcoSpold) to the deployed app; wrote and published an engineering plan as a formatted Artifact, then saved it to the repo as `docs/plans/plan_09-13_import-feature.md` at the user's request. No code changes — planning only, execution not started.
- User flagged the sidebar not visually distinguishing the active section. First pass colored each of the 7 types differently; user corrected this — they wanted one plain neutral highlight, not per-type colors. While investigating, found a real bug: `AppSidebar` called `useParams()` but is rendered as a sibling of `<Routes>` in `App.tsx`, outside any matched `<Route>`, so it always returned `{}` — the active-item highlight had never worked on any page. Fixed by switching to `useLocation().pathname` parsing instead, with a single neutral `bg-neutral-200`/`dark:bg-neutral-700` active style.
- User also flagged the Process Edit/View tab bar (screenshot): with 5-7 tabs not fitting one row, `TabsList`'s `w-fit`/`justify-center` caused the wrapped last tab to float centered below the pill background instead of wrapping left-aligned inside it. Fixed across all 14 Edit/View pages (`w-full`, left-aligned wrap, auto height, non-stretching triggers via `[&>*]:flex-none`) — same copy-pasted-per-type-page pattern as everywhere else in this codebase, so the fix is mechanical across all 14 files each time.
- User then said Edit/View pages still felt cramped/wrong-sized generally (new screenshot). Used `/plan` (`EnterPlanMode`) per the user's explicit request for a written plan before executing. Root cause: the 7 Form pages were hard-capped at `max-w-3xl` (768px, huge dead space on wide screens) while the 7 Detail pages had no width cap at all (edge-to-edge, unbalanced) — two different, both-wrong strategies. Plan approved; unified both to `max-w-4xl`, and changed `LangTextField` (shared by all 7 forms) to lay English/简体中文 side-by-side instead of stacked for single-line fields, cutting form height roughly in half.
- User said "字还是很挤" (still cramped) after that. Root cause this time was the shared `Card` component's `--card-spacing` token (only 16px padding) plus tight `pt-4`/`gap-4` spacing under every tab and within `LangTextField`. Bumped `Card` padding to 24px (affects all Card usages app-wide, including List/SignIn), tab-content spacing to `pt-6`/`gap-6` across all 14 pages, and enlarged the "English"/"简体中文" caption text from `text-xs` to `text-sm`.
- User pointed out the Flows list table (screenshot) required horizontal scrolling to reach the Actions column, because `TableCell`'s default `whitespace-nowrap` let a long Description force the table wider than the viewport. Fixed in `DatasetList.tsx` (shared by all 7 list pages): Description truncates with an ellipsis + hover tooltip (`max-w-0 w-full truncate`), Name/Actions stay `whitespace-nowrap` so they never get pushed off-screen — confirmed via a headless-Chromium check that the table container's `scrollWidth` now equals `clientWidth` (no overflow).
- All of the above verified in-browser this session via a Playwright driver script (mocking Supabase REST responses and a fake `sb-<ref>-auth-token` localStorage session, since this sandbox has no outbound network access to the live Supabase project) — `tsc`/`eslint` clean throughout, zero console errors on each screenshot. Not yet pushed; committing next at the user's request.

## 2026-12-04 — Team baselines and version history (branch `faith-dec-4`)

Added teams modelled on TianGong LCA / openLCA collaboration: a shared baseline
per team, owner-approved change requests, and an immutable numbered version
history with restore. Migration `202612040001_team_baselines.sql`; acceptance
test `supabase/tests/team_baselines.sql` (proposal → approval → stale-edit
refusal → restore, plus access and reference rules). All earlier database
suites still pass with the migration applied. UI: `/teams`, `/teams/:id`, and a
baseline/version panel on team dataset pages. Not yet applied to the live
Supabase project.
