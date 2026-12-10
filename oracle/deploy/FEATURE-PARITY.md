# Current LINK BASE migration contract

Baseline: main cc65cb07e5c8ddf27a3a6ae7ccf14e0bd99fab37 (actual original application source). This is a source-compatibility audit, not a live deployment or completed feature migration.

- Main bridge allowlisted methods: 113.
- Before this change: 111 on the Oracle branch.
- Missing current methods: getLinkSortSettings, saveLinkSortSettings.
- Those two settings handlers are now copied from the pinned main source, and the view-count response includes the same sortMode field while preserving the Oracle branch's existing viewer/admin checks.
- The bridge allowlist now matches all 113 names in the pinned source. No allowed origins were added or changed.

See legacy-bridge-contract.json and ../legacy-bridge-contract.test.mjs. Source-level coverage does not prove runtime compatibility, browser UI parity, actual credentials, or production data availability. The independent chat/Supabase, notices, surveys, game/ranking/media and other transports require separate end-to-end acceptance tests. Main and the trial API continue to have separate data and authentication.

## Integration status

| Area | Existing implementation / remaining work |
| --- | --- |
| Core links, official links, Trash, memos | Private snapshot/SQLite storage + signed server-only core implementation already exists; production activation disabled |
| Favorites and view counts | Private engagement migration and signed operations already exist; no production activation |
| Login, identities, terms, admin and audit | Original GAS session/authorization path; must be preserved, not replaced by demo passwords |
| Link sort settings | Original GAS script properties and audit-only authorization retained; both method handlers and the actual visitor, admin and audit sorting UI aligned with the pinned main source |
| Chat and files, notices, surveys | Existing GAS/Supabase services and trial implementations are distinct; actual production integration unverified |
| Music, games, rankings, saves, logs, preferences | Separate original application dependencies; source contract does not verify these |

The active GAS web loader still serves the isolated main-derived preview and the real HTTPS trial diagnostics. It does not serve the actual production dataset. No production Sheets records, credentials, tokens, or Supabase data were retrieved, exported, or modified. No new communication relay, public endpoint, or network permission is introduced. Production rollout must use the existing authorized application access path, separately validate end-user permissions, and satisfy the cutover and recovery gates in ../legacy/README.md. Do not activate a parallel writer or switch data stores until the operator has a verified backup, a consistent frozen snapshot and authorization for the deployment.

The source alignment includes the original five ordering modes, hidden-count privacy, stable DOM reordering, cache-version updates, and the upstream sort settings and popularity regression tests. These updates apply to the original application source package, not the isolated GAS web preview. Existing application communication endpoints and access-control settings are unchanged.

The original application music player now includes the pinned main playback-race, repeated queue occurrence and native pause-control fixes, while preserving the branch's existing listener cleanup and source disposal. No audio transport, credentials, authorization, catalog data, or deployment settings were changed. These are source-level feature parity fixes; live browser and production music-service integration remain unverified.

Notice UI compatibility: the pinned main's existing authenticated notice-publishing policy/status/history API is now supported by the original application client, retaining the branch's extended survey forms and unread/pending counts. The client uses the existing service and only offers direct publication when that service explicitly reports an enabled policy. Missing RPC keeps the ordinary approval request flow. No Supabase migration, initial enable, permission change, or live publication was performed. The server must already support the existing authenticated policy contract; its live availability is not established by the mocked client tests. The separate GAS web preview is unchanged.


## Existing-data mode (operator decision, 2026-12-10)

The operator chose to keep the existing authoritative spreadsheet and Supabase stores rather than import production records into SQLite. For this mode keep the data-migration switches disabled (unset or "0"): ORACLE_CORE_ENABLED, ORACLE_CORE_ENGAGEMENT_ENABLED and ORACLE_MIGRATION_CHECK_ENABLED. The existing GAS authentication and application handlers remain authoritative. Do not enable the trial demo as a production backend, create a parallel writer, or move records between the two systems.

The new editor-only ExistingDataCheck.gs companion reports readiness for the six core sheet schemas, with no record reads, no spreadsheet changes, no secret values in its result, and no network calls. The application regression suite also exercises the real legacy Sheets link-read path, including publication restrictions, with these flags disabled. Use only in an authorized original backend project, not the standalone GAS preview loader. No new frontend bridge, origin exception, public endpoint or access-policy change is part of this mode.

A verified source package can be prepared using the existing release.mjs command without the SQLite cutover preparation. Any deployment must use an already authorized application origin and the existing authenticated service integrations. The standalone GAS preview loader has only a page-fetching doGet; it does not contain the original backend or its authenticated RPC handlers. An authorized Apps Script deployment of the original application is required for real operations; simply updating the two preview HTML files does not establish that integration. Live role-specific verification and access approval remain required. Existing-data mode does not imply Oracle now executes the legacy GAS operations.

### Source-only release for existing-data mode

Use `node oracle/deploy/prepare-existing-data.mjs prepare NEW_PRIVATE_DIR` on a clean checkout and verify it with the `verify` subcommand. The destination parent must be a private operator-owned directory. This packages the original application release and the editor-only header preflight with a separate three-flag *expectation* file. It creates no SQLite database, export, credentials or live property replacement. Only the existing release's public subdirectory is a potential web root; keep the whole preparation private. Verification binds the source to its Git commit and checks the package and disabled flag expectations. CI tests this using repository code only. It does not validate the actual live Apps Script properties, enable a new origin, implement a proxy or provide a standalone GAS frontend. Deployment and end-to-end access verification require the authorized existing application administrator. Do not upload this package or its backend source to a public web root.
