# Oracle API foundation

Phase 27: isolated health, synthetic preview, optional test authentication, a read-only adapter for a dedicated synthetic Google Sheet, and a Finder-style GAS test workspace with optional admin CRUD with durable SQLite storage. No existing production files or data are changed. Production authentication, production Sheets, link data, chat and existing UI are not implemented.

## Local verification

From the repository root, with Node.js 22:
```sh
node --test oracle/*.test.mjs
node oracle/server.mjs
```

## Container

```sh
docker build -t linkbase-api ./oracle
docker run --rm -p 127.0.0.1:8080:8080 linkbase-api
```

For a managed deployment, use oracle as the build context, port 8080, and /health as health check. Terminate HTTPS at the authorized reverse proxy. Configure ALLOWED_ORIGINS as comma-separated exact HTTPS origins of approved frontends, or leave empty for server-only testing. CORS is not authentication. Do not expose private data until identity and authorization checks are implemented. No wildcard or arbitrary forwarding.

An authorized deployment mechanism must exist on the target VM (e.g. a configured management platform). GitHub commits alone do not install the container. Do not alter the existing Nginx installation until its configuration and ownership are verified.

## Migration gates

- Confirm VM management access, resources, deployment tooling and HTTPS domain.
- Verify health endpoints in an isolated environment.
- Follow `gas/README.md` to test GAS HTML Service compatibility, including exact iframe origin and HTTPS/CORS. Full navigation, storage, PWA and assets remain to be verified.
- Design authenticated application APIs and migrate ordinary authorized data operations using a separate test dataset.
- Run regression and security tests before production changes.

## Optional demo authentication

Disabled by default. Set both DEMO_VISITOR_HASH and DEMO_ADMIN_HASH in the server's private environment to enable. Generate **different** random test credentials for each role, locally and outside CI:

```sh
node -e "const c=require('node:crypto'),p=c.randomBytes(24).toString('base64url'),s=c.randomBytes(16);console.log('Test password:',p);console.log('Hash:',s.toString('hex')+':'+c.scryptSync(p,s,32).toString('hex'))"
```

Run twice; store only the hashes in server configuration. Keep the corresponding test passwords private. Never use existing LINK BASE passwords or commit test secrets. Only expose over verified HTTPS to authorized test participants. The API uses random opaque tokens, 30-minute memory-only sessions, explicit admin checks, logout and a global 20-login-attempts/minute bound. This global limit and single-process memory store are **not** a production-ready identity service. Production migration requires preserving visitor restrictions, existing account identities, revocation, audit roles and appropriate data access controls.

The GAS preview now has a separate demo login section. Its token is held only in memory. Data remains synthetic; an optional dedicated demo sheet may supply the authenticated item list. The public preview always remains a fixed fixture. It neither accesses production Sheets nor provides an arbitrary proxy. Real deployment and browser testing are still required.

A branch-scoped GitHub Actions workflow runs the Node 22 test suite on Oracle changes.

## Optional read-only demo Google Sheet

1. Create a NEW spreadsheet for synthetic samples only. Never configure a production or personal spreadsheet.
2. Name its tab DemoItems and put exactly id, title, category in row 1. Put up to 20 fictional samples in rows 2 through 21. IDs must be unique ASCII alphanumeric/underscore/hyphen strings; titles and categories must be text. Do not enter personal information, URLs or credentials.
3. In a dedicated Google Cloud project, enable the Google Sheets API and configure a dedicated service account with no domain-wide delegation or unrelated access. Grant its email Viewer access to only the synthetic sheet.
4. If service account key creation is allowed by your organization's policy, provision its JSON key via the deployment platform's secret-file mechanism. Do not upload the key to GitHub, Apps Script, logs, or the Docker build context. Give the container's unprivileged node user read access to the mounted file, not write access. If key creation is disallowed, do not bypass policy; use an approved identity method instead.
5. Configure DEMO_SHEETS_ID with the new sheet ID and DEMO_SHEETS_CREDENTIALS_FILE with the path to the mounted secret file. Both demo auth hashes must also be configured. Omit both Sheets settings to use the built-in fixtures. Partial or invalid configuration stops startup.
6. After authorized HTTPS deployment, sign into the GAS test page with the separate demo credentials. The authenticated item list and admin sample count will read the test sheet. The public connectivity preview does not read it.

The adapter uses the Google OAuth service account flow with the Sheets read-only scope and the fixed DemoItems!A1:C21 range, never caller-supplied destinations. It uses short outbound deadlines, a 15-second data cache and coalesces simultaneous refreshes. Invalid schema, permission errors or upstream failures fail closed (HTTP 503), not stale-data fallback. The Sheets adapter has no write API; the separate demo store never writes to Google Sheets. Google recommends its official auth client libraries for production; the dependency-free JWT exchange here is scoped to the test adapter and needs further review before production use.

References:
- https://developers.google.com/identity/protocols/oauth2/service-account
- https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/get

Live Google OAuth/Sheets and GAS browser verification require the actual test environment. CI mocks Google responses and never accesses the live sheet.

## Finder test workspace

See `gas/README.md`. The GAS default page uses the Finder-style layout with the authenticated demo data reader; `?view=diagnostics` retains the original connectivity test. The frontend has search, categories, in-memory favorites, light/dark themes, refresh, session expiry and logout. CI runs frontend model/API-client tests in addition to the API tests. Actual Apps Script deployment, real browser testing, existing identity policy, full UI parity and production migration remain pending.

## Optional writable admin demo

Set DEMO_MUTATIONS=1 only for an isolated test deployment with both demo authentication hashes configured and neither Sheets configuration set. Startup refuses to combine writes with a Sheets connection. With the flag omitted, all data stays read-only. The existing fixtures initialize a process-local store, limited to 20 sample items; changes are lost on restart unless DEMO_DATA_DIR is explicitly configured; replica synchronization is not supported. Do not use real data.

The Finder workspace shows add, edit and confirmed delete controls only when the authenticated administrator receives canEdit=true from the API. POST /api/v1/linkbase/demo/admin/items accepts only explicit create, update or delete operations on the synthetic records, checks the admin session, validates bounded fields and requires the last revision number. Stale revisions return 409. No automatic write retries are performed; refresh the list after a failed or uncertain response. Visitors can only read the sample data. The public preview is unchanged.

CI tests role enforcement, read-only mode, data validation, stale revisions, capacity, session revocation and the frontend API client. Live GAS and OCI browser tests and production migration are still outstanding.

## Optional notices and group chat demo

Enable DEMO_COMMUNICATIONS=1 only on the isolated test API, with both demo authentication hashes configured and neither Sheets setting present. It is disabled by default and independent of DEMO_MUTATIONS. No live service, production data, personal information, existing passwords, links or attachments should be used.

GET /api/v1/linkbase/demo/notices and /chat require an authenticated test session. POST accepts bounded plain text operations; only admins can publish or delete notices and moderate chat, while either role can send a chat message. Sender role and timestamps are server-generated. A session can post at most once every two seconds, and the whole store accepts at most 60 posts per minute. Notices are capped at 20; chat retains the newest 100 messages. Chat data is process-local and is cleared on restart; notices can optionally use the durable demo collection. There is no persistent individual identity, persistent history, approval workflow, read receipts or real-time push in this demo.

The Finder sidebar shows the two panels only when the login response enables the feature. The active visible panel refreshes after a 10-second interval; no background polling takes place when leaving the panel or hiding the document. Writes are not automatically retried. Admin deletion requires confirmation. The browser renders messages as text, not HTML or clickable links. Production moderation, privacy, identity, storage, existing approval rules and integration remain separate work. Actual GAS/OCI deployment and browser testing remain outstanding.

## Optional private chat, replies and reactions

The DEMO_COMMUNICATIONS flag also enables the isolated private chat panel. Participants explicitly opt in; the server assigns a random, session-scoped public ID and exposes only the role and ID of opted-in active peers (up to 64 participants). GET /api/v1/linkbase/demo/direct returns only messages involving the authenticated session, even for administrators. POST supports join, leave, post, reply, reaction and deletion of one's own private messages. Replies must refer to a retained message in the same conversation. The server limits direct history to 200 entries globally and returns at most 100 per participant. Leaving participation, logout or expiry deletes related private messages for both parties; expiry cleanup runs on subsequent API requests. Closing the panel stops polling but does not itself exit participation. A new login has a different identity and cannot restore old history.

Group and direct messages support a reply reference and five predefined emoji reactions (one per session per message; select the same emoji again to remove it). Only reaction counts and the requester's own choice are returned. Group moderation remains admin-only. Private message deletion is sender-only, with confirmation in the UI; no admin access to unrelated conversations. All data is temporary, not end-to-end encrypted, and intended only for controlled synthetic testing. Do not enter actual personal information, URLs or credentials. Production identity, persistent storage, abuse reporting, blocking, consent rules, notification/read receipts, attachments and browser/OCI verification remain outstanding.

## Optional survey demo

Enable DEMO_SURVEYS=1 only in the isolated Oracle test API with demo credentials configured and no Sheets connection. The feature is disabled by default. GET /api/v1/linkbase/demo/surveys lists authorized surveys; POST handles create, publish, close, draft deletion and answering. Admins create immutable drafts, publish them, close responses and view anonymous aggregate counts and short-text answers. Visitors can view published/closed surveys and answer open surveys. Drafts and aggregate results are not returned to visitors. Admins cannot submit visitor responses.

Each survey supports up to five single-choice, multiple-choice or short-text questions, optional/required answers, and two to five distinct choices per selection question. The API allows a maximum of 20 surveys and 100 submissions per survey, with one response per authenticated visitor session, not per person. A fresh login creates a new session. Only fictional test answers should be submitted. Surveys and responses are temporary by default, or durable if DEMO_DATA_DIR is configured; no production approval workflow, real identity tracking, editable forms, exports, branching, attachments or persistent data are implemented. The Finder panel supports draft creation, confirmed lifecycle actions, response forms and choice counts/progress bars. Actual deployment and browser testing remain necessary.

## Optional entertainment demo

Set DEMO_ENTERTAINMENT=1 with demo authentication enabled. The read-only authenticated GET /api/v1/linkbase/demo/entertainment endpoint returns the existing 11-game arcade catalog plus factory and race, and the ten-track BGM manifest. The embedded 2048 test game reuses the original pure move/merge functions verbatim; it has touch-friendly direction buttons, keyboard controls, scoring and game-over detection. Its state is temporary and it never writes to original scores, rankings, accounts or saves.

Other games are catalog entries only unless the operator configures DEMO_GAME_ORIGIN as an exact HTTPS origin of the authorized existing deployment. Launches open normal original game routes in a new tab, without transmitting the demo token or altering the existing authentication and access checks. This is not a full port of those games. If that origin is not configured, no external game links are shown.

Music is disabled for actual playback unless DEMO_MEDIA_ORIGIN is configured as the exact HTTPS origin of an authorized media host serving the ten fixed /audio/bgm/track-N.mp3 paths. Configure this only for audio the operator has the right to distribute, and allow the approved GAS iframe origin via CORS on the media server. No MP3 bytes are copied or served by the Oracle API; no arbitrary URL forwarding, credentials, or player proxy is provided. Manual playback, native seek/pause controls, previous/next, volume, and stop are available. Playback stops on leaving the music panel or logging out and pauses when the document is hidden. Rankings, existing game saves, the full game suite, existing music requests and playlist management, live browser/media testing and OCI/GAS deployment remain separate work. CI checks catalog metadata and original game rule parity, authentication, fixed URLs, and script syntax, not live audio playback.

## Existing backend compatibility gate

See `legacy/README.md` for an optional signed, server-to-server verification of the existing GAS session role, expiry, access gates and authorized-response counts. The original backend stays authoritative. This endpoint does not issue sessions, return records, migrate credentials, or change production data. It is disabled by default and independent of demo authentication. Test in a separate authorized environment with fictional data only.

## Deployment readiness

See `deploy/README.md` for actual-process and Docker smoke tests, the initial loopback-only Compose service, authorized VM preflight, rollback, and remaining real OCI/GAS release gates. CI tests the service startup and HTTP behavior in addition to the unit tests. No actual OCI or GAS deployment is implied by a successful CI run.

## Optional persistent synthetic items

Set DEMO_DATA_DIR to a dedicated private absolute directory on a local disk or Docker volume, only with DEMO_MUTATIONS=1 and isolated test credentials. Node.js 22.13 or later is required for the built-in node:sqlite module; use the current Node.js 22 LTS patch release. The service user must own the directory (0700) and database file (0600). The SQLite store preserves the item list and its revision in one transaction, refuses invalid or unrelated database files instead of reseeding them, and returns HTTP 503 on storage failures. The Finder administrator view indicates persistent mode. Sessions, favorites, chats and game state remain temporary. Notices and surveys can be saved in separate durable collections when enabled. No real data should be stored here. See `deploy/README.md` for the optional named-volume deployment and offline backup instructions.

## Optional persistent notices, surveys and verified offline backups

With DEMO_DATA_DIR and DEMO_COMMUNICATIONS=1, the existing notice collection uses `linkbase-demo-notices.sqlite`; with DEMO_DATA_DIR and DEMO_SURVEYS=1, survey definitions, publication status and anonymous test responses use `linkbase-demo-surveys.sqlite`. Existing item data retains its original schema. Each collection is updated in a SQLite transaction with schema and size validation (up to 2 MiB of serialized collection data). A failed write returns 503 without reporting success. Chat messages, participant identities, respondent session markers, login tokens and favorites are never persisted. A new session can answer a previously answered open survey: one response per session is not one response per person. Keep all data fictional. See the deployment README for the offline backup and restore CLI, which verifies checksums and database content and refuses existing destinations.

## Legacy schema preflight

See `legacy/README.md` and `legacy/OracleSchemaAudit.gs` for the opt-in administrator-only header inventory on a separately authorized fictional legacy GAS copy. It compares eight known sheet schemas with the demo storage coverage and blocks real migration until field and access-policy parity is implemented. It does not read data rows, export records, write sheets, or contact Oracle. Node CI tests the source header definitions and simulated GAS access; actual test spreadsheet execution remains pending.

## Full link-record schema prototype

`legacy/link-schema.mjs` defines a separate offline SQLite rehearsal schema for all 13 normalized legacy link fields. `link-schema.test.mjs` compares the real source's header/record mapping and tests on-disk round-trip and rollback safeguards using fictional data. The running demo still stores only three item fields; its databases, authorization and APIs are unchanged. This is not an importer or a new link-serving service. See `legacy/README.md` for schema details and release blockers.

## Auxiliary legacy schema prototypes

`legacy/auxiliary-schema.mjs` defines separate offline storage for 8 official-link fields, 14 trash fields and 5 memo fields, with original-reader fixture tests. Together with `legacy/link-schema.mjs`, these cover 40 normalized field positions in four collections. No running API, existing storage, original access checks or production data are changed. See `legacy/README.md` for the separate memo gate and remaining release blockers.

## Favorites and aggregate views rehearsal

`legacy/engagement-schema.mjs` adds an independent offline prototype for the two VisitorFavorites and three LinkViewCounts fields, plus fixture-only reference validation and public-count link ranking. It covers five more normalized field positions, for a total of 45 across six collections. The projections require an already-approved fictional link list; they are not authorization or API endpoints. Existing code, user identity, click histories, per-user rankings, game rankings and real data are unchanged. See `legacy/README.md`.

## Common GAS ranking rehearsal

`legacy/game-ranking-schema.mjs` defines a separate offline schema for the standalone legacy GAS ranking's four record fields and division key, with fixture-only top-50 ordering across all 17 divisions of 11 games. Tests compare the original standalone GAS code and client division catalog. This does not migrate actual scores, game saves, player identities, the distinct world ranking service, or submission authorization. See `legacy/README.md`.

## World-game ranking rehearsal

`legacy/world-ranking-schema.mjs` defines separate offline SQLite fixture storage for neon-race, quarry and flow-foundry best-score rows, with distinct fictional player references, game-specific score validation and top-50 dense ranks. Tests use existing game score conversions and compare the repository ranking SQL's ordering. No live ranking, player authentication, score submissions, original games or save data are changed. See `legacy/README.md` for the remaining release gates.

## Mini-game save archive rehearsal

`legacy/game-save-archive.mjs` preserves the existing version-1 mini-game transfer bundle (20 allowlisted storage keys and two optional transfer-code slots) in an independent checksum-verified offline SQLite fixture. The existing browser transfer and progress hooks are tested with fictional values. No game-specific data is converted, no live user data or identity is collected, and no production game or API is modified. See `legacy/README.md` for coverage and deployment limits.

## World-game save archive rehearsal

`legacy/world-save-archive.mjs` preserves the three current world-game browser save envelopes in a separate checksum-verified offline SQLite fixture. Tests exercise original save readers and state loaders, race track validation and restored-race score invalidation. The new archive wrapper is not an existing browser import format. No live data, wallet, identity, ranking service or original game is modified. See `legacy/README.md`.

## Common offline rehearsal management

`legacy/rehearsal-cli.mjs` creates, inspects, backs up and restores a coherent nine-database fictional fixture set using the existing versioned schema modules. It checks cross-database link references and produces count-only reports and file checksums. It does not alter the running demo API or merge or migrate live data. See `legacy/README.md` for commands and release gates.

## Admin rehearsal inspection API

Set `DEMO_REHEARSAL_DIR` only for an isolated synthetic demo with its own demo credentials and no Sheets connection. `/api/v1/linkbase/demo/admin/rehearsal` returns validated count-only inspection metadata to a current administrator session. Finder displays an opt-in inspection panel; visitors cannot access it. The inspection uses one coalesced worker, a five-second inspection deadline and five-second result/failure cache, and a 24 MiB total fixture limit. The source must remain immutable and private while mounted. No records, paths, hashes or write/restore operations are exposed. See `deploy/README.md` for isolated container/Coolify preparation; no live deployment has been performed.

## Core spreadsheet migration importer

`legacy/CoreSnapshotExport.gs` and `legacy/core-import.mjs` implement an opt-in private offline export/import of the four actual core collections from an operator-frozen spreadsheet backup into independent versioned SQLite staging files. The current demo API and production access/serving behavior are unchanged. See `legacy/README.md` for usage, limitations and release gates.
