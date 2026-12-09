# Phase 11 — Existing authentication and data compatibility

This is a migration verification gate, not a production login replacement. It is deliberately separate from the synthetic Finder demo. Keep `main`, `test`, the production Apps Script deployment and its real data unchanged.

## Existing behavior verified from source

The original `Code.gs` (source blob eaa61c14f531911be7617ed098bef94d67dc25e8) remains the authority for these checks.

| Existing behavior | Source functions | Migration rule |
| --- | --- | --- |
| Visitor password and browser binding, ban and downtime | authenticateVisitor, createVisitorSession_, isSessionValid_ | Do not issue a new session or loosen restrictions. |
| Admin shared-password and supported identity login | authenticateAdmin, authenticateAdminWithSupabase, requireAdmin_ | Use the existing authorized session and verify role on the server. |
| Audit-only token | authenticateAdmin, isSessionValid_ | Not accepted as visitor/admin. Separate audit flow still needs migration. |
| Daytime/night session lifetime in JST | sessionDeadline_, cachedSessionDeadline_, isSessionValid_ | Preserve the actual expiry, including existing revocation/generation checks; no replacement with the demo 30-minute rule. |
| Visitor terms, profile and reply gates | getLinks, visitorLinksForValidatedSession_, getLinksForToken_ | Invoke the existing getLinks(token) normally; never use a special bootstrap or parallel-login option. |
| Link data, favorites and other writes | getLinks, getVisitorFavorites, setVisitorFavorite, saveLink, deleteLink | Do not change existing tables or send records or URLs to the migration checker. Writes remain out of scope. |

The proof sends only a role, expiry time, current gate and the numbers of link/category entries in the authorized response. It never sends the original session token, credentials, browser ID, school, filter, link URLs, profile, favorites, messages or other records. The original session must pass server-side validation before and after the ordinary data read. No token is created by the new endpoint, and no privileged operation is granted by the response.

## Isolated test setup

1. Create an authorized test copy of the existing GAS backend with its required dependencies and dedicated fictional data. Do not use the live project, production script properties, database credentials or live data. Preserve existing access checks.
2. Include the companion `OracleSessionCheck.gs` from this folder. Keep the original Code.gs unchanged. This file depends on the existing backend; it does not belong in the standalone demo GAS project.
3. Deploy the Oracle test API through an authorized deployment mechanism with HTTPS. Use a single instance for this test. Generate a fresh 32-byte random shared signing key outside GitHub (for example, `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`). This is a service-to-service signing secret, not an SSH private key. Store it privately in GAS script properties and the Oracle test service environment; never place it in HTML, logs, commits or browser code.
4. Set `ORACLE_MIGRATION_CHECK_ENABLED=1`, `ORACLE_MIGRATION_ISSUER` (an operator-chosen unique test deployment ID, 8–80 ASCII letters, numbers, underscores or hyphens), and `ORACLE_MIGRATION_SHARED_KEY` on both sides. Set `ORACLE_MIGRATION_API_ORIGIN` on GAS only to the approved HTTPS API origin with no trailing slash. The endpoint is disabled by default.
5. In the authorized test copy, use the existing login flow to obtain the current test session. Invoke `oracleCheckMigrationSession(token)` using the test project's server-side call mechanism. Do not paste tokens into chat, command logs or a URL. The function calls the new fixed endpoint and returns a verified status, not session credentials. Do not expose a generic RPC proxy or change the existing bridge allowlist just to run this check.
6. Test valid visitor/admin sessions, expired/revoked sessions, pending terms/profile/reply gates and rejection of audit-only sessions. Compare the counts and expiry with the existing response, and confirm that no new session, record, or write is produced.

## Security and release gate

The request is signed with HMAC-SHA256 over the exact UTF-8 payload, checked for issuer/audience, role, schema, timestamp (±30 seconds), expiry and replay. Oracle refuses browser-origin requests; no CORS exception or arbitrary forwarding is provided. The nonce cache is bounded and process-local; this is not a durable production identity service. HTTPS is required in deployment. Requests and secrets must not be logged. Disable the feature and remove the temporary secret after testing. A compromised signing key could forge a check result, but the check does not authorize data access or issue credentials.

Node CI verifies the signature exchange with mocked Apps Script APIs, rejects tampering/replay/invalid roles and tests the current source's session-deadline function. Actual GAS and OCI connectivity, browser login, persistent storage, data migration, existing UI parity and the remaining features still need live verification. Do not switch production until these checks, backup and rollback are complete.

## Phase 17 — Read-only legacy schema preflight

The original `Code.gs` source defines 13 Links columns; the synthetic SQLite item store currently retains only id, title and category. The other ten columns, including publication state, must not be silently dropped. Matching three fields is not a compatible production link record, and does not grant any new access. In particular, the original authorization/publication rules remain authoritative; there is no importer, new link-serving endpoint or change to them in this phase.

| Existing sheet | Source of expected columns | Current migration coverage |
| --- | --- | --- |
| Links | HEADERS, readLinksFromData_, rowToLink_ | Three comparable demo fields; ten unmapped; all real-data imports blocked |
| Trash | TRASH_HEADERS | Not migrated |
| OfficialLinks | OFFICIAL_HEADERS | Not migrated |
| Memos | MEMOS_HEADERS | Not migrated |
| ChatMessages | CHAT_HEADERS, CHAT_IMAGE_HEADERS | Original history and attachments not migrated |
| ClickLogs | CLICK_LOG_HEADERS | Not migrated |
| NoticeReads | ensureNoticeReadSheet_ | Original read receipts not migrated |
| LinkViewCounts | linkViewsSheet_ | Not migrated |

These are eight explicitly verified sheets from Code.gs, not an exhaustive inventory of all storage sources. Actual notice/survey data, account identity, private chat, favorites, game records, media and approval workflows are unverified in this audit. The existing demo notice/survey databases are not evidence that their production equivalents have been migrated.

### Run only on a dedicated test copy

1. Include `OracleSchemaAudit.gs` in a separately authorized legacy GAS test project with the original backend dependencies and a dedicated fictional spreadsheet. Do not deploy it over production. Preserve existing access checks. The original spreadsheet property in the test copy must point only to that fictional spreadsheet.
2. In that test project set `ORACLE_SCHEMA_AUDIT_ENABLED=1` and `ORACLE_SCHEMA_AUDIT_TEST_SHEET_ID` to the same dedicated test spreadsheet ID. This configuration is a guard against accidental mismatch, not proof that the chosen project is isolated. The operator must verify isolation beforehand.
3. Use the normal authorized administrator session of the test project to invoke `oracleAuditMigrationSchema(adminToken)` through its existing server-side mechanism. Never paste the token into chat, URLs, or logs. Do not extend the public bridge allowlist or add a generic spreadsheet reader. The original ADMIN session is verified before and after the inventory; visitors and audit-only sessions are not accepted.
4. Inspect the returned fixed-schema report. It reports missing required/optional columns, duplicate known columns, counts of unknown/blank columns, physical data row counts and the current demo field coverage. It does not return unknown header text, spreadsheet IDs, row data, URLs, individual records or credentials. It reads only the first row, never calls sheet creation or data-writing functions, and never sends data to Oracle. Optional Links columns follow readLinksFromData_ and missing values require review; the other schemas use conservative review rules. Physical row count means last used row minus one, not a count of valid records. Sheets wider than 512 columns are flagged instead of read.
5. The report deliberately sets `migrationReady:false` and every sheet's `migrationStatus:'blocked'`, even when headers match. Do not use header agreement as permission to import. Resolve data model, publication/access parity, source ownership, privacy, references, record validation and backup/rollback before implementing a real migration. Disable the audit after testing.

Node CI uses the actual legacy header definitions and an in-memory GAS API mock to prove the report detects schema drift and data loss, doesn't read data rows, refuses non-admin sessions, and doesn't expose unknown header text. It does not run against an actual spreadsheet. No production data is accessed or copied by CI.

## Phase 18 — Full normalized link-record schema rehearsal

The offline `link-schema.mjs` prototype defines a separate SQLite STRICT table, `legacy_link_records`, with all 13 fields returned by the original `rowToLink_` function, plus a row-position column for preserving original order. This is independent of the current demo item database and does not alter the API or its three-field demo storage.

| Original Links column | Prototype SQLite column | Type / preservation |
| --- | --- | --- |
| ID | id | TEXT, unique |
| タイトル | title | TEXT |
| URL | url | TEXT, inert storage only |
| カテゴリ | category | TEXT, empty value retained |
| メモ | memo | TEXT, multiline text retained |
| お気に入り | favorite | INTEGER, 0 or 1 |
| 作成日時 | created_at | TEXT, existing normalized date string |
| 更新日時 | updated_at | TEXT, existing normalized date string |
| 利用者に公開 | visible_to_visitors | INTEGER, 0 or 1 |
| 開き方 | open_mode | TEXT, internal or external |
| NEWラベル | is_new | INTEGER, 0 or 1 |
| 非公開フィルター | excluded_filters | JSON array or SQL NULL |
| サムネイルURL | thumbnail_url | TEXT, inert storage only |

The original normalized invalid-state value (excludedFilters=null) is distinct from an empty array. The schema preserves that state and all three original boolean fields; it does not evaluate them or make publication/access decisions. The old GAS remains the authority for access. No URLs or images are opened, fetched or served by this prototype. Existing production links must not be loaded into the demo or served based on this schema alone.

The rehearsal uses only synthetic records generated by running the actual source's row-normalization functions on fixture rows. It uses a new empty database, fixed columns, prepared statements, version checks, uniqueness constraints, SQLite transactions and a normalized-record read-back equality check before commit. A nonempty destination, duplicate ID, missing/extra field, invalid type, malformed Unicode or over-limit value is rejected without silently truncating or replacing data. The current rehearsal limits are 1,000 records and 16 MiB of normalized JSON per batch, original field write lengths where known, and 256 characters for normalized timestamp text. These limits are test design choices; production sizing and source data profiling remain necessary. Normalized object parity does not imply preservation of original spreadsheet cell types, formulas, unknown columns, formatting or raw malformed input.

Run the fixture tests from the repository root with Node.js 22.13+:

```sh
node --test oracle/link-schema.test.mjs
```

CI compares all 13 original headers and normalized object keys, creates an isolated SQLite file, closes and reopens it, compares the normalized records (including empty fields, Japanese text, multiline memo, timestamps and invalid-state values), and checks rejection of duplicates, invalid input, nonempty targets and unrelated schemas. No production importer, database migration, new API route, URL fetching, permission change or actual server deployment is included. The Phase 17 inventory still correctly reports three comparable fields in the running demo; this offline prototype now covers all 13 normalized fields but does not unblock the real migration.

## Phase 19 — Official links, trash and memo schema rehearsal

`auxiliary-schema.mjs` defines three separate SQLite STRICT databases for the normalized records returned by the original `getOfficialLinks`, `getTrash` and `getMemos` functions. Each database has a distinct application identifier and schema version. They are not added to the running demo, its backup utility, or a public endpoint.

| Legacy collection | Fields preserved in the offline prototype | Original access boundary |
| --- | --- | --- |
| OfficialLinks | 8: ID, name, URL, description, icon, kind, created/updated dates | Existing viewer gate, with visitor profile and reply checks |
| Trash | 14: all 13 normalized link fields plus deletion date | Existing administrator gate |
| Memos | 5: ID, title, body, created/updated dates | Existing administrator gate plus the separate memo session bound to its parent admin session |

Together with the separate Phase 18 Links schema, 40 normalized field positions across four collections can be represented in the offline prototypes. The count includes fields shared between Links and Trash. This is not a claim that all four collections have been migrated or all source cell values have been preserved. The prototype retains the original response order (including reversed trash ordering and memo updated-date sorting), multiline text, icon strings, normalized dates, and the original null/empty-array distinction for invalid-state metadata. URL and thumbnail strings are inert; no external requests or access-policy evaluation is performed. The current database version does not merge records or implement trash restoration, publishing, memo login, or CRUD endpoints.

Only use fictional records in fresh temporary databases. Fixed identifiers, prepared statements, SQLite constraints, exact normalized-field validation, uniqueness checks, and transaction read-back equality prevent silent truncation and partial writes. Limits are 1,000 records and 16 MiB of normalized JSON per batch; known original write limits and a 256-character normalized date-text limit are enforced. Unrecognized schemas, malformed values, duplicate IDs, nonempty destinations and unknown collections are rejected. The schema retains normalized returned values, not raw spreadsheet cells, formulas or formatting. Production capacity, ownership, privacy, credentials, authorization, integration and backup/rollback remain release blockers.

The memo database is isolated to avoid treating administrator login alone as memo authorization. Original credential verification, session binding and expiration must be retained before any memo API is implemented. The existing backup CLI intentionally continues to handle only the running synthetic demo's three databases. Do not put real memo contents or other actual user data into fixture files or CI.

Tests run the actual original source's normalization/reader functions using fictional spreadsheet and authorization mocks, compare all expected headers and returned keys, and check a close/reopen round trip and rejection cases in SQLite. These mocked tests verify the storage format and the original readers' calls to their gates, not the actual credential verification or live spreadsheet environment.

```sh
node --test oracle/auxiliary-schema.test.mjs
```

## Phase 20 — Favorites and aggregate link-view schema rehearsal

`engagement-schema.mjs` defines another independent, offline SQLite STRICT prototype. The legacy `VisitorFavorites` sheet has two columns (利用者, リンクID), while `LinkViewCounts` has three (リンクID, 閲覧数, 公開). This adds five field positions to the 40 normalized field positions covered by Phases 18–19. The fixture link-ID table supports foreign-key checks; it is not a replacement for the full link record schema or the original authorization system.

| Collection | Stored fields | Boundary |
| --- | --- | --- |
| VisitorFavorites | profile identifier, link ID | Composite uniqueness prevents duplicate favorites for the same profile/link pair. The legacy profile is derived from a browser secret under an authenticated visitor session. The prototype never stores that secret or accepts actual user data. |
| LinkViewCounts | link ID, nonnegative safe integer count, boolean visibility | Keep the original count and visibility separately; do not convert private counts into public rankings. |

The tests exercise the original `visitorFavoritesProfile_`, `getVisitorFavorites`, `linkViewsSnapshot_` and `getLinkViewCounts` functions using fictional data and mocked dependencies. The fixture-only favorites projection also intersects stored favorites with a supplied already-approved link-ID list. This extra intersection is a conservative test-design choice, not a replacement for the original session, publication and per-visitor access checks. A profile identifier is not proof of identity. Neither projection is an API, and no client-provided identity or allowlist should be trusted by any future API.

The aggregate ranking prototype sorts approved links with public counts in descending count order, assigns sequential ranks, uses the supplied approved-link order to break ties, and retains the legacy zero-count default when a count record is absent. Links outside that list and nonpublic counts are excluded entirely, including from ranks. The ranking and tie-break rule are new test design choices; exact production UI parity has not been established. No individual click history, per-user click ranking, tracking identifiers, or game leaderboard is imported or implemented. Raw click logs and game score sources remain outside this phase. No URLs are fetched or served.

Only fictional, bounded fixtures are accepted: up to 1,000 link IDs and view rows, 10,000 favorites and 8 MiB of JSON. Duplicate rows, unresolved link references (including stale favorites/counts), invalid or fractional counts, invalid profile formats, extra fields and foreign schemas are blocked rather than repaired or discarded. These limits and strict validation are rehearsal choices; existing data with unresolved references or unexpected values must be reviewed before a real migration. The original source order is retained and inserts occur in a transaction into empty tables with read-back verification. No existing DB is overwritten. The prototype remains separate from the running API and the synthetic-demo backup CLI.

```sh
node --test oracle/engagement-schema.test.mjs
```

Actual user identity, existing data reconciliation, source-side access policy, retention and authorization, deployment and integration remain unverified. Do not put real browser secrets, profile hashes, user histories or live records into fixtures or CI.

## Phase 21 — Common GAS game ranking schema rehearsal

The original branch contains a standalone GAS common ranking in `docs/mini-games-ranking/Code.gs` and its client `virtual/arcade/gas-ranking.mjs`. This phase matches their 11 games and 17 divisions, rather than assuming that every current game or ranking backend shares that format. The distinct world-ranking path described in `virtual/arcade/world-ranking.mjs` and `virtual/arcade/SOURCE.md` is not migrated here. The actual deployed ranking service and its current storage are not verified.

`game-ranking-schema.mjs` defines a separate offline SQLite STRICT table for the four normalized legacy ranking fields (submission ID, public nickname, score, acceptance timestamp), plus the division key and original record position. Submission ID uniqueness is scoped to each division, not to a nickname; records sharing a name are not merged. Existing stored historical bot names may be represented as data, but no bot credentials, automatic submission, score generation, or registration permission is implemented. The old standalone GAS list format returns the top 50 per division, ordered by score descending, then acceptance time ascending, then stable source order. The local fixture projection reproduces that ordering and omits submission IDs. The board games retain the original submission constraint of CPU levels 1–20; malformed or historical inconsistent records outside this limit are rejected for review, not clamped or silently dropped. Other scores must be nonnegative safe integers. Canonical four-digit-year UTC ISO timestamp text, normalized valid submission IDs and valid nickname strings are required.

All writes are into an empty rehearsal database, with a transaction, uniqueness constraints, explicit schema/version checks and read-back equality. Limits are 10,000 fixture records and 4 MiB of serialized records per batch; production data volume has not been measured. Only fictional test data is used. Tests compare the original backend's board constants, header definitions and actual list calculation with the client division catalog and the new store for every division, including a >50-row division, repeated names, equal scores, equal timestamps and separate submission-ID namespaces. No real ranking records or save data are loaded, and no external network calls are made. The existing score eligibility rules, actual play verification, player identity, game saves, public registration controls, world rankings, API integration, and live deployment remain separate release gates. This prototype does not alter the running demo's backup format.

```sh
node --test oracle/game-ranking-schema.test.mjs
```

## Phase 22 — World-game ranking compatibility rehearsal

The world-game score path is separate from the standalone GAS submission ranking in Phase 21. The original `virtual/arcade/world-ranking.mjs` and `sql/arcade-rankings-world-games.sql` define three additional normal-mode games: neon-race, quarry and flow-foundry. The ranking query in `sql/arcade-rankings.sql` uses a per-player/game/mode best-score row, dense ranks (ties share a rank), score descending, update time ascending, player ID ascending, and a top-50 limit. The offline prototype uses a new SQLite database with fictional player IDs and nicknames, score rows, foreign keys and these ordering rules. It does not merge records by nickname or expose the player ID in the ranking projection.

| Game | Stored score | Fixture validation |
| --- | --- | --- |
| Neon Race | 1,000,000,000 minus elapsed milliseconds | Positive integer up to 999,999,000; faster completed laps sort first |
| Quarry | Cumulative shipment count | Positive integer up to 1,000,000,000 |
| FLOW FOUNDRY | districts × 100 + zero-based city level + 1 | Positive integer up to 1,000,000,000, remainder modulo 100 in 1–51 |

The validation of encoded race/city scores is stricter than the legacy backend's generic numeric cap; inconsistent historical values are rejected for review, not silently changed. The prototype stores an already-verified snapshot of fictional best scores, not runs or a score-submission/identity service. It has no credentials, secret hashes, production user IDs, save data or external network requests. Its limits are 1,000 fictional players, 3,000 score rows and 4 MiB of JSON. A new database is required; reference, schema, duplicate and round-trip checks run before accepting a fixture. Tests execute the actual game-side score transformations, compare the source SQL's ranking rules and exercise SQLite close/reopen and rank projections. They do not execute PostgreSQL, verify the real deployment, authenticate players, or reproduce score submission/eligibility checks. The original SQL source also needs separate validation before any fresh PostgreSQL installation; this phase does not modify it. No Supabase project or original ranking service is accessed or changed.

```sh
node --test oracle/world-ranking-schema.test.mjs
```

Game save formats, existing identity/credential continuity, actual run verification, production score inventory, database integration and backup/rollback remain release gates. Keep actual records out of fixtures and CI.

## Phase 23 — Portable mini-game save archive rehearsal

`game-save-archive.mjs` stores a single, independently validated, fictional version-1 `link-base-mini-games` transfer bundle in a new SQLite STRICT database. Its allowlist matches all 20 browser-storage keys in `virtual/arcade/migration.js`, with the two optional Suika/Pacman transfer-code slots. This preserves the original values as opaque strings, including legacy/native formats; it does not interpret, normalize, convert or execute those values. Incompatible SUIKA7/native/Pacman representations can therefore remain archived without becoming valid playable states. This is coverage of the existing bundle, not of every save format or every game.

The archive enforces the original 500,000-character per-value limit and 2,000,000-byte import-file limit, a canonical version-1 timestamp, exact top-level fields, well-formed strings, known keys and a SHA-256 digest of the canonical serialized bundle. It refuses a nonempty archive, unrelated database, invalid schema or checksum mismatch. The digest detects accidental corruption; it is not a signature or evidence of a legitimate game result. The database is an offline fixture, not a network endpoint or shared account store.

The restore operation only returns the existing portable JSON bundle for review/import; it never writes to a user's browser or replaces the current game. Tests use the existing migration script in a mocked browser to confirm the bundle is exportable/importable, the old confirmation gate runs, higher numeric best scores are retained, unrelated storage is untouched, and original 2048 board validation accepts the restored fictional board. The existing Suika/Pacman progress loader and original score hooks are also exercised with a mocked game restore callback, confirming an incompatible queued code falls back to the original-format save without erasing the queued/native data and a resumed ordinary run cannot emit a ranking finish. This is a hook-level regression test, not proof that all real game codes restore, all games have resume support, or every score submission path is secured.

No identity store, authentication token, wallet, virtual-world save, real player record, live ranking request or account-specific transfer is included. The original browser importer may replace supported game values after explicit confirmation; export and retain the current browser data first. The offline archive does not replace the production transfer UI or the synthetic-demo backup CLI. Actual game-specific restore testing, browser/device testing, ownership, privacy, full source-format coverage, production integration and deployment remain release gates.

```sh
node --test oracle/game-save-archive.test.mjs
``

## Phase 24 — World-game save archive rehearsal

The original browser-local `virtual/save.js` uses version-1 JSON envelopes. This isolated SQLite archive preserves the exact original raw values of three explicitly selected keys: `linkBaseVirtualSaveV1:quarry` (Quarry schema 2), `linkBaseVirtualSaveV1:factory` (FLOW FOUNDRY schema 1), and `linkBaseVirtualSaveV1:race` (Neon Race track version 2, tutorial version 0 or 1). Its new archive wrapper is `link-base-world-saves` version 1; unlike the Phase 23 mini-game bundle, it is not an existing browser import format. The archive accepts one to three supported saves and never writes to browser storage. A restored archive is a set of original raw save strings for an isolated rehearsal, not a browser migration feature.

Quarry records include equipment, raw materials, processed goods, output buffers, cargo, truck trip/manifest/paid state, cash, production progress and position. FLOW FOUNDRY includes district, resources, equipment, totals, counters and the original offline-progress timestamp. Race records include past times, record counts, sound/tutorial settings and the optional active run (vehicle position, time, energy, rivals, reward ID and event list). The original loaders retain their existing reset/clamp and offline-progress behavior. The archive does not run simulation, award credits, merge wallets, regenerate reward IDs or make ranking-eligibility decisions.

The validator accepts only the current observed writer shapes, rejects unknown fields and unsupported schema versions, and limits each original value to 100,000 characters (the original readSave limit). It preserves the entire accepted original string without re-encoding the payload. Archive validation checks structure and selected value constraints, not every game-specific semantic rule; the real game loader remains authoritative. An unsupported value must be kept separately and reviewed rather than discarded or converted. A single archive can be inserted into a new versioned SQLite database, with transaction/read-back equality, SHA-256 checksum, schema verification and no overwrite. The checksum detects corruption, not malicious replacement or legitimate score provenance. Do not collect actual player data in CI. Wallet, identity, credentials, unrelated virtual worlds and game-ranking databases are excluded.

Tests invoke the original save writer and reader with in-memory browser storage, the Quarry and FLOW FOUNDRY state loaders, and the original race validator with the actual vendored Three.js track geometry. The original race resume closure is tested with mocked UI/start/persistence dependencies and the actual score hook: a resumed ordinary race invalidates the run and retains its reward ID. Continuous-world rankings retain their separate existing rules. These are offline source-level/SQLite regression tests, not a rendered WebGL gameplay test, a real browser storage migration or verification of reward/ranking authorization. No existing save or production game is modified.

```sh
node --test oracle/world-save-archive.test.mjs
```

Actual browser/device testing, authorized per-user transfer design, existing-data reconciliation, wallet/reward consistency, service integration, production backup/rollback and deployment remain release gates.

## Phase 25 — Common offline rehearsal-set management

`rehearsal-set.mjs` coordinates the nine separate, versioned SQLite prototypes from Phases 18–24. It does not merge their physical schemas, create a live database service or attach production storage. `rehearsal-fixture.mjs` generates a fixed fictional dataset spanning all nine databases. `rehearsal-cli.mjs` provides a common command-line interface; its create command accepts no external data input.

| Database | Scope |
| --- | --- |
| rehearsal-links.sqlite | Normalized link records |
| rehearsal-official.sqlite | Official links |
| rehearsal-trash.sqlite | Deleted links |
| rehearsal-memos.sqlite | Memo records |
| rehearsal-engagement.sqlite | Favorites and aggregate link views |
| rehearsal-gasRanking.sqlite | Common GAS score fixtures |
| rehearsal-worldRanking.sqlite | World-game score fixtures |
| rehearsal-miniSaves.sqlite | Portable mini-game save fixture |
| rehearsal-worldSaves.sqlite | Three world-game save fixtures |

A set is only accepted if its nine files and manifest exist, every database passes its existing schema and record validation, the engagement mirror contains exactly the ordered active-link identifiers, no link is both active and trashed, and both game archives exist. These extra cross-set rules are conservative fixture consistency checks, not production access-control or reconciliation rules. Read-only inspection returns counts and format metadata, not individual records, URLs, nicknames, or identities. The manifest records names, sizes and SHA-256 hashes; it detects accidental changes, not a maliciously rewritten set. Files are limited to 64 MiB each and 128 MiB total, in addition to the original schema limits.

From a local authorized Node.js 22.13+ environment, with an existing private parent directory, use absolute canonical paths and new destination names:

```sh
node oracle/legacy/rehearsal-cli.mjs create /absolute/private/rehearsal-001
node oracle/legacy/rehearsal-cli.mjs inspect /absolute/private/rehearsal-001
node oracle/legacy/rehearsal-cli.mjs backup /absolute/private/rehearsal-001 /absolute/private/rehearsal-backup-001
node oracle/legacy/rehearsal-cli.mjs restore /absolute/private/rehearsal-backup-001 /absolute/private/rehearsal-restored-001
```

Each set is offline and must be exclusively managed by one operator. The source must not be written while these operations run; there is no distributed lock or cross-database live transaction. Directories and files must be private and owned by the operator, with no symlink aliases, unexpected files or SQLite sidecars. Creation and copy operations use a new directory and write the manifest last after validation. On a handled failure they attempt to remove only their own known generated files; an interrupted or incomplete directory is not a valid set and needs explicit operator review. The original set and existing destination are never overwritten. Backups preserve the exact database bytes and manifest metadata and are not encrypted. The prior synthetic demo service's backup utility is separate and unchanged.

CI tests creation of all nine schemas, read-only inspection, exact file-level backup/restore, cross-database reference mismatches even after rehashing, cleanup after rejected input, and the four CLI commands in separate Node processes. This is one common management tool for independent fixture databases, not an application repository/service layer or a production migration. Live service integration, real source data reconciliation, session/permission parity, production backup automation and actual Oracle deployment remain release gates.

## Phase 27 — Actual core spreadsheet migration importer

The original application remains online and authoritative. This operator-run offline tool accepts an actual frozen, private spreadsheet backup, rather than generating only the previous fictional fixture. It stages four independently validated SQLite databases in a new private directory: Links (13 normalized fields), OfficialLinks (8), Trash (14) and Memos (5). The new import tool is separate from the demo databases and does not expose any imported record through the demo API. Memo data is stored in its own restricted file; the original memo-specific credential/session requirement remains a mandatory release gate.

### Export and import, when the operator is ready

- In the standalone, editor-only LINK BASE Data Inventory project, point SOURCE_SPREADSHEET_ID at the private, frozen copy named LINK BASE Migration Backup. Do not deploy this project or configure the live spreadsheet. Ensure the source is authorized for export, not shared, and is no longer being edited. Add CoreSnapshotExport.gs and set CORE_MIGRATION_EXPORT_ENABLED=1. Run exportCoreMigrationBackup_ from the editor. It reads only the four named sheets, refuses formulas and unsupported cell types/dimensions, preserves sheet rows and typed values (date fields converted to ISO), and creates an unshared Drive JSON file. It checks permissions before writing records, logs only the file name and disables the flag after success. No credentials, token or browser identity tables are exported. Do not send the export through chat, email, GitHub, or public sharing. Owner-only Drive access must be confirmed; the DriveApp permission guard is not a replacement for operator review of the actual source or organization policies.
- Transfer the JSON only over an authorized private channel (for example, SFTP over the existing SSH session), into an operator-owned 0700 directory on the VM. Restrict the file to 0600 before import. Keep the source backup and export privately for reconciliation. No public HTTP upload endpoint is provided.
- Run the following from the repository with Node.js 22.13+, using canonical absolute paths and a new destination directory with an existing parent:

```sh
node oracle/legacy/core-import.mjs import /absolute/private/core-export.json /absolute/private/core-stage-001
node oracle/legacy/core-import.mjs inspect /absolute/private/core-stage-001
```

Input is bounded to 8 MiB, with at most 1,000 data rows per supported collection. Larger snapshots, formulas, unknown headers, duplicate IDs, nonempty rows without IDs, unsupported flags/open modes, and active/trash overlaps require explicit reconciliation rather than truncation. The two original optional Links headers can be absent and retain original defaults. Missing optional collections are recorded separately from empty collections; Links is mandatory. Only wholly empty rows are skipped. The tool reproduces the original normalized reader semantics for supported values, keeps invalid exclusion metadata as null rather than treating it as public, retains link order, reverses trash order and sorts memos by update time. It does not preserve spreadsheet formulas, formatting, comments, or arbitrary unknown fields; the original frozen copy is the source of truth for those. Exports are not cross-sheet transactions, so do not edit the copy during export.

The importer creates four private database files and a manifest of source and database SHA-256 checksums; the existing per-collection validators perform transaction and normalized read-back equality checks. It verifies the new set and checks source file stability before writing the manifest last. Incomplete staging directories are invalid; handled failures attempt to remove only generated files. Inspection rechecks schema, contents and hashes and outputs counts, absent-table status and invalid link-exclusion count, not record values. No overwrite, automatic activation, credential migration, network access, production writes or fallback access policy. A checksum is not a signature or authorization decision. The four files contain actual confidential data if the source does: keep them offline, private, and out of the running demo, logs, CI and source control. This is a real data staging/import path, not a full production cutover. Favorites, views, logs, accounts, approvals, chats, notices, surveys, rankings and saved games still need real-source import/reconciliation and serving paths. Existing UI and legacy session authorization remain unchanged.

CI uses fictional source sheets only, tests the actual original four reader functions, editor export permission guards, new on-disk import, schema round-trip, invalid data refusal and CLI invocation. The actual Apps Script Drive export and private transfer are not yet live-tested. Do not deploy any imported record until the existing application service layer enforces all original access checks and the operator verifies source counts and rollback.


## Phase 28 — Primary core storage and existing GAS integration

The four collections can now be activated into a **separate mutable SQLite database**, using the previously verified snapshot, rather than serving an immutable stage or demo record. No production deployment, real data transfer, or activation is performed by committing this code.

`node oracle/core-store.mjs activate /absolute/private/core-stage-001 /absolute/private/core.sqlite` creates a NEW 0600 database in an operator-owned 0700 directory and prints the dataset ID, original snapshot timestamp, record counts and missing source tables. Activation refuses existing destinations and verifies the entire private stage, schema and record round trip. Review missing collections and reconcile the frozen source before activation. Do not commit data or secrets. `node oracle/core-store.mjs inspect /absolute/private/core.sqlite` verifies the active database and returns counts.

The Node service enables the fixed, POST-only `/api/v1/linkbase/core/rpc` route only if all of the following environment variables are configured:

- ORACLE_CORE_ENABLED=1
- ORACLE_CORE_DB (canonical absolute path of the activated, private database)
- ORACLE_CORE_DATASET_ID (the ID printed at activation)
- ORACLE_CORE_ISSUER (a distinct 8–80 character ASCII service identifier)
- ORACLE_CORE_SHARED_KEY (a new random 64-character lowercase hex key, used as UTF-8 text, kept private and distinct from the earlier proof/demo credentials)

The root Code.gs has the matching server-only adapter. Existing public method names, original authentication/session checks, terms/profile/reply gates, link visibility filtering, memo-specific authorization and audit calls remain. The original browser bridge is unchanged. The GAS script properties require ORACLE_CORE_ENABLED, ORACLE_CORE_DATASET_ID, ORACLE_CORE_ISSUER, ORACLE_CORE_SHARED_KEY, and ORACLE_CORE_API_ORIGIN (an exact HTTPS origin with no trailing slash). Do not set the enable flag until both the correct data and service endpoint are ready. The Node API and GAS adapter default to disabled. The signed service principal is trusted to enforce the original user permissions; the signing key must never be made available to a browser, public function, shared script editor or another service. The endpoint authenticates the server, not the end user. No end-user session token, password, or visitor identity is sent to Oracle. Browser Origin and non-POST requests are rejected. A 30-second timestamp window, dataset binding, fixed operation/argument allowlists and nonce replay checks are enforced. Successful mutation nonces are retained durably within the write transaction. No automatic retry after uncertain write outcomes.

Supported original methods: getLinks/readLinksForDisplay_, saveLink, deleteLink, getTrash, restoreTrash, deleteTrashPermanently, emptyTrash, getOfficialLinks, saveOfficialLink, deleteOfficialLink, getMemos, saveMemo, deleteMemo. All four collections switch together. SQLite transactions move an entire link to/from Trash including the thumbnail; an omitted exclusion setting retains its prior invalid/null state rather than accidentally publishing it. New writes reject conflicting active/trash IDs, unsupported URL formats and malformed data. The original Sheet-based link operation logs remain in Sheets, and logging is best-effort after the SQLite mutation. Active core reads bypass the original shared data caches and do not fall back to potentially stale Sheets on network failure. The implementation currently reads a bounded collection as a whole (at most 1,000 records and 16 MiB of serialized record data per collection); benchmark actual workloads before calling this a speed improvement. No general SQL execution endpoint, database file download, or public admin API is introduced.

**Cutover gate:** prepare a fresh, authorized, frozen snapshot, stop ALL legacy writers (including old deployed GAS versions, scheduled jobs, direct Sheet edits, other scripts and any older bridge URL), verify the stage counts and activate only one authoritative database. Only then switch the same original application's GAS deployment/configuration, with a narrowly scoped HTTPS reverse proxy for this route, TLS, bounded request body (256 KiB) and request rate limiting. Do not relax unrelated HTTPS access controls. The current OCI instance has not been reconfigured. Verify authorization, read/write, deletion, restore and persistence with the actual deployment before reopening writes. The old spreadsheets are not automatically mirrored after activation. If any writes have occurred in Oracle, do NOT simply disable the flag and return to stale Sheets: freeze writes, retain the Oracle database and reconcile/export changes before switching back. A complete production database backup/recovery and reverse-migration procedure is still a release requirement. Keep all actual records, key values and source exports private.

This phase does not move accounts, password verification, sessions, chat, notices, surveys, favorites, view counts, game saves, rankings, other logs or ancillary preferences. Their original GAS/Supabase paths remain in place. The new CI tests use synthetic records and mock GAS service dependencies to exercise the actual root Code.gs entry points, and use a real local HTTP server and SQLite files for request/transaction/persistence tests. They do not claim live Apps Script, OCI, full legacy browser UI or production data validation.


## Phase 29 — Favorites and view-count migration

The same private editor export now emits version 2, including VisitorFavorites and LinkViewCounts. The original favorite hash format and IDs are retained (including records referring to deleted links), but browser secrets and session tokens are not exported. If LinkViewCounts does not exist, the exporter reconstructs aggregate counts from the ClickLogs link-ID column, just as the legacy backend did; it does not export the raw click history. A missing source is recorded distinctly. Duplicate/malformed engagement records require explicit reconciliation. The existing 8 MiB export cap remains; larger exports must be handled separately rather than silently truncated.

The existing import command verifies the combined snapshot, writes the four core staging databases and private engagement data with the same checksum manifest, then creates a NEW primary database on activation. The primary schema is now version 2. A version 1 staging snapshot can still be inspected/activated for core-only use, but engagement operations are explicitly unavailable, never implicitly initialized to zero. An already activated schema-v1 primary database is not automatically upgraded or overwritten; if it contains writes, retain it and reconcile those writes before migration. Use the latest exporter to capture all six collections once, after freezing every old writer and before enabling the new backend. Do not use an older backup for the final cutover.

When the activated database reports engagement.ready=true, set ORACLE_CORE_ENGAGEMENT_ENABLED=1 in the matching existing GAS deployment in addition to the existing core configuration. The original favorite and view APIs are retained, and GAS still verifies visitor identity, link access and admin privileges. Hidden view totals are omitted from visitor responses. Favorites, counts and view visibility are durable in SQLite; legacy click history and administrative analytics remain in Sheets. For new clicks, GAS saves and flushes the original click-log row first, then records its link ID, visit ID and persisted timestamp through signed RPC. The database deduplicates new click events across retries and process restarts. No raw browser ID, clicked URL or user secret is included in the count event. Historical events at or before the frozen export cutoff are already represented by the source aggregate and are not incremented again.

Because Sheets and Oracle are independent, this is not an atomic cross-service transaction: a lost RPC after a successful log append can temporarily undercount. A same-visit retry repairs the count; a private editor-only reconcileOracleLinkViews_ can repair other missing events. During maintenance, freeze all click-log edits/deletions and old writers, set ORACLE_CORE_VIEW_RECONCILE_ENABLED=1, and run the function repeatedly if needed. It reads only the ID, link ID and timestamp columns, sends batches of at most 200 new events, advances a row cursor after successful batches, and disables its flag at completion. Each invocation scans at most 2,000 rows. If rows changed, clear ORACLE_CORE_VIEW_RECONCILE_CURSOR and begin again from row 2. Keep the logs until reconciliation is complete. The function is not on the browser bridge. Click-event storage is bounded to two million post-cutover events; favorites and view entries are bounded to 100,000 and 10,000 respectively (the export byte cap may be reached earlier). Capacity errors stop operations instead of deleting records. Recovery and live performance must be verified before deployment. The active database backup/restore/reverse migration and broader chat, notice, survey, game and account migration remain incomplete. CI uses fictional sheets, mock GAS services, and real local SQLite/HTTP; no live deployment or production records have been accessed.
