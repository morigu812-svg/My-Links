# Deployment validation (Phase 12)

## What has been prepared

- The application is isolated in the oracle directory and the migration branch.
- The actual-process smoke test starts Node.js or a newly built Docker container using disposable credentials, checks real HTTP requests for health, authentication, CORS, authorized edits, notices, chat, survey, catalog, signed migration proof and logout, then stops and cleans up its temporary service.
- No requests reach the existing GAS, production database, media host or OCI during CI.
- The initial Compose configuration binds a health-only API to 127.0.0.1:18080, without altering the existing Nginx, ports 80/443 or production services. The image runs as node, with a read-only filesystem and restricted capabilities/resources.

## Before deployment on the existing instance

Confirm an authorized execution channel is available on the actual VM. The following harmless shell preflight is suitable for an authorized existing terminal session or, if the instance supports it, OCI Run Command. No sudo, SSH private key, secrets, file modifications or server restart are involved.

```sh
id -un
uname -m
command -v node >/dev/null && node --version || true
command -v docker >/dev/null && docker --version || true
command -v git >/dev/null && git --version || true
```

Oracle's Run Command documentation lists Oracle Autonomous Linux, Oracle Linux, CentOS and Windows Server as supported platform images; Ubuntu is not listed. An enabled agent alone does not prove commands can run. On a supported configured instance, Run Command runs as ocarun and needs its own IAM permissions; root-required operations need separately granted OS privileges. Do not grant unrestricted sudo, disable access controls or replace the existing VM to force this test. If no authorized execution path works, stop and recover access using the supported instance administration process.

Reference: https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/runningcommands.htm

## Validate before installing

With an authorized checkout of the reviewed Oracle branch and Node.js 22 available:

```sh
node --test oracle/*.test.mjs
node oracle/deploy/smoke.mjs --node
```

With an already authorized Docker installation (no automatic installation or permission changes):

```sh
node oracle/deploy/smoke.mjs --docker
docker compose -f oracle/deploy/compose.yaml config -q
```

The tests use disposable credentials and loopback only; they create no public endpoint. On an actual production VM, confirm adequate CPU, memory and disk before building an image. Prefer an isolated test environment.

## First isolated deployment

Only after the operator confirms the runtime, spare resources, and that loopback port 18080 is free:

```sh
docker compose -p linkbase-oracle-test -f oracle/deploy/compose.yaml up -d --build
curl --fail --silent --show-error http://127.0.0.1:18080/health
```

Expected: {"ok":true,"service":"link-base-cloud"}.

Rollback removes only this Compose project, not any existing service:

```sh
docker compose -p linkbase-oracle-test -f oracle/deploy/compose.yaml down
```

This deployment is deliberately health-only. Do not publish it or use production credentials yet. Once the VM check succeeds, an authorized administrator must configure a dedicated test HTTPS origin on the existing approved reverse proxy, keeping all existing virtual hosts and routes unchanged. Verify certificate and endpoint, then configure the isolated GAS project's exact allowed origin and demo credentials using private runtime settings. The original application remains unchanged. No extra OCI resources are provisioned by this procedure.

## Release gate

Actual OCI deployment, reverse-proxy configuration, public HTTPS validation, GAS deployment and browser verification require authorized access to the target environment. A successful GitHub Actions container test is not evidence that any of those steps have occurred. Do not switch production before the existing authentication, data and full UI migration and regression checks are complete.

## Browser integration test (independent of OCI)

The migration-only CI also runs the actual Finder templates and real Node API request handlers in Chromium and WebKit. The fixture serves separate loopback HTTPS origins and embeds the frontend in a sandboxed iframe. The HtmlService template dispatcher is exercised with a simulated Apps Script runtime. Disposable passwords and test records are generated for each run; all external browser requests are blocked. The temporary self-signed certificate is accepted only by the fixture's browser contexts, not by deployed application code.

The test covers desktop/mobile login, admin-only data editing, visitor search and favorites, theme, notices, group chat, survey creation/publication/response/results, the 2048 board, music listing with playback disabled when no media origin is configured, and logout. This is not testing the real Apps Script runtime, actual iPad hardware, OCI TLS certificate, live Sheets, original production account access, or live audio playback. Those remain release gates.

To run on an existing authorized development machine with Node.js 22, OpenSSL and the test browsers:

```sh
npm install --no-save --package-lock=false --ignore-scripts @playwright/test@1.65.2
npx playwright install chromium webkit
node oracle/deploy/browser-smoke.mjs chromium
node oracle/deploy/browser-smoke.mjs webkit
```

The tests do not require an OCI connection or access to production credentials. No changes to production dependencies or the original app are needed.

### Sandbox and chat regression coverage

The Finder and diagnostic forms explicitly target their own frame. External game links retain their explicit new-tab target. The browser test rejects unexpected top-level navigation and uncaught page errors instead of ignoring them. It also checks group-chat keyboard entry (Enter to send, Shift+Enter to insert a newline), direct-chat opt-in, replies, reactions, a third administrator session's inability to read unrelated messages, and participant-exit cleanup. These checks use the simulated sandbox with the real API handlers; they are not an actual school iPad or deployed Apps Script test.

## Phase 15: optional durable synthetic items

The default health-only Compose project is unchanged. For a separate authorized synthetic test deployment, create a private local env file (0600) containing the two demo password hashes and exact ALLOWED_ORIGINS. Do not commit the file or use production credentials. Use the optional `compose-persistent.yaml` with a distinct Compose project name; it binds only to loopback port 18081 and mounts a named volume at `/app/data`. The image creates that directory for the non-root `node` user. An existing authorized Docker runtime is still required.

```sh
DEMO_ENV_FILE=/absolute/private/demo.env docker compose -p linkbase-oracle-persistent -f oracle/deploy/compose-persistent.yaml up -d --build
```

For a regular Node.js process, choose a new dedicated directory owned by the service user with permissions 0700 and set DEMO_DATA_DIR to its absolute path and DEMO_MUTATIONS=1. Use an up-to-date Node.js 22 LTS (node:sqlite available without a flag from 22.13). SQLite stores the synthetic item list and revision in `linkbase-demo-items.sqlite`; optional notices and surveys now have separate databases. Do not use network filesystems, shared volumes across replicas, or a production database. The service refuses an invalid, foreign or insecure database instead of wiping it. A failed or uncertain mutation requires refreshing the list, not blindly retrying.

To back up, stop the isolated service cleanly and copy its database to a separate private backup directory using the authorized service user's normal file access. Do not copy a live SQLite file or delete the Docker volume; if a journal exists, resolve recovery before taking a backup. To restore, stop the service, preserve the old database, restore a verified backup into a separate private directory or test volume, then start and validate there first. Do not overwrite the current database or delete backups automatically. This is a documented offline procedure, not a scheduled backup system. Sessions remain memory-only and old sessions become invalid after restart; chat, favorites and game state remain temporary; notices and surveys persist if their feature flags are enabled.

The Node test suite starts the real API in a subprocess, edits an item, stops and restarts it, and checks that the data/revision are restored and the old token is rejected. The Docker smoke test recreates the entire disposable container using its private named volume and checks persistence of items, notices and surveys. Test volumes are removed after testing. Neither test contacts the actual OCI instance or production data.

## Phase 16: notices, surveys and offline backup utility

The optional durable deployment also supports DEMO_COMMUNICATIONS=1 and DEMO_SURVEYS=1. Set these in the private test environment file only if needed. The existing item DB is unchanged; each enabled persistent feature has a separate SQLite database in DEMO_DATA_DIR. No chat history, account identity, credentials or session tokens are retained. The respondent-session marker is lost on restart, so the duplicate-answer rule remains per session, not per account. These are synthetic test stores and not production identity or data migration.

Stop the isolated service cleanly before backup. From an authorized Node.js 22.13+ environment running as the owner of the private data directory, use absolute canonical paths with existing parents and **new** destination directories:

```sh
node oracle/demo-backup.mjs backup /absolute/private/demo-data /absolute/private/backup-001
node oracle/demo-backup.mjs restore /absolute/private/backup-001 /absolute/private/restore-test-001
```

The CLI copies only the three known database files that exist, requires the original items DB, refuses SQLite journal/WAL sidecars, checks SHA-256 digests before and after copying, and validates the database schemas and records in the new directory. The backup manifest detects corruption, not malicious replacement of both files and manifest. Backups contain the fictional response text, so keep them private; they are not encrypted by the tool. It must not run while the service is live: it does not acquire a global offline lock. It never overwrites an existing destination or automatically replaces the original data. Restore to a new directory, verify the result in a separate test service, then explicitly choose whether to change the configured data directory. For a Docker named volume, arrange an authorized stopped-service maintenance container with the volume mounted read-only and a separate writable, private backup location owned by its non-root service user. The image includes `/app/demo-backup.mjs`; use the same CLI with those mounted absolute paths. Do not grant new permissions or delete the original volume merely to run backup. No scheduled backups are configured.

CI exercises actual restart and Docker recreation for the three databases, rejects stale sessions, confirms chats are not restored, checks survey write rollback and anonymous storage, and tests verified backup/restore, tamper detection and refusal to overwrite. These are local/CI tests, not live OCI or GAS deployment.

## Phase 26 — read-only fixture inspection; optional Coolify preparation

The default Docker image still runs as the unprivileged node user. The additional `compose-rehearsal.yaml` describes an independent inspection-only deployment (loopback port 18082, no production data, no writable demo store or Sheets). On an authorized host with Node.js 22.13+ and the complete repository, the Phase 25 CLI creates the fixed fictional rehearsal set in a new private directory. The directory and files must be owned by the actual container service UID, with directory 0700 and files 0600. Do not relax permissions or seek elevated access merely to deploy this feature. The source must be stopped/immutable and mounted read-only. If the authorized operator cannot create a matching private directory, leave this optional feature disabled.

Prepare a new private test env file containing only the demo password hashes and exact allowed HTTPS origins. No production credentials. For Docker Compose, set DEMO_ENV_FILE to that file and DEMO_REHEARSAL_SOURCE to the canonical absolute fictional fixture directory, then use the separate project and Compose file. The mount uses create_host_path:false so a missing source is not silently created. No real host or domain has been configured.

For a future Coolify Dockerfile-based application, use this repository's `オラクル` branch, build context `oracle`, `Dockerfile` and internal port 8080. Keep the default health endpoint `/health`. Use a dedicated authorized read-only bind mount at `/app/rehearsal` and set `DEMO_REHEARSAL_DIR=/app/rehearsal` only when the source is ready; retain the actual service UID and private file permissions. Keep the existing API/GAS origin restrictions, separate test credentials and deployment boundaries. These are configuration requirements based on this repository, not a verified live Coolify setup or current UI walkthrough. Do not expose the private source directory or backup commands via the web. The default service does not enable this feature. The offline CLI remains the only method of creating/restoring sets.

The admin inspection endpoint is a fixed GET route, requires an active admin token before and after the worker runs, and returns only count and timestamp metadata. The worker has a five-second inspection deadline, a 24 MiB total DB size limit, a five-second result/failure cache and shared in-flight request handling. The source must be offline/immutable; a cached result is not real-time verification. A failed check returns generic HTTP 503, with no private paths or record content. CI tests local Node, a separate non-root Docker test container with a read-only fixture mount, and the Finder admin panel through a simulated GAS iframe. The disposable Docker inspection test matches the fixture owner UID instead of changing host permissions. Real Oracle, Coolify and GAS deployment are pending.


## Consolidated release and recovery preparation

The original application remains the release target; do not replace it with the demo Finder. This command combines the already implemented six-collection migration with a complete original static build, verified SQLite backup/restore, and matching **disabled** private GAS/Oracle configuration:

```sh
node oracle/deploy/prepare-cutover.mjs /absolute/private/export.json /absolute/private/new-cutover https://your-authorized-origin.example
```

Use the current combined version-2 export from a fresh, authorized frozen spreadsheet copy and a clean verified checkout. The destination parent must be private and owned by the invoking user. The destination must not exist. The result contains the immutable import stage, separate primary database, backup, separately restored database, full release, private oracle.env and gas-properties.json, and count-only summary.json. Keep the entire output private. Only release/public is a potential static web root. Never publish the parent directory, the API sources, GAS configuration, database, keys or backup. No live writes, deployment, firewall change, GAS project modification, origin allowlist change or service activation occurs. Missing source tables and a false bridgeSourceAllowsOrigin require review before any live cutover.

`node oracle/core-backup.mjs backup PRIVATE_DB NEW_PRIVATE_DIR` creates a transactionally consistent SQLite snapshot using VACUUM INTO and validates it, including the durable click-event ledger. This can delay active writers: run during a quiet period. The restore command writes to a new private path only. `node oracle/core-recovery.mjs VERIFIED_BACKUP NEW_PRIVATE_JSON` exports the six normalized legacy collections for manual reconciliation; it does not automatically replace a spreadsheet and does not preserve post-cutover event receipts in the JSON. Retain the SQLite backup for exact restoration. Backups are not encrypted or automatically transferred off-site. A backup schedule has not been installed on the host.

The release workflow now runs the original regression suite, Oracle API tests, Node/Docker smoke tests, synthetic Finder browser smoke tests, release verification and fictional combined cutover preparation. CI never uses actual application data. This is a compatibility-first hybrid deployment preparation, not a complete backend conversion: the original GAS authentication, remaining Sheets data, existing chat/notice/survey services and file storage, and existing game ranking/save systems remain authoritative for their current functions. Full live migration of those dependencies, production authorization and actual browser operation remain unverified. Do not enable the generated flags, replace existing deployments, stop legacy services or switch authoritative data until the relevant live checks and reconciliation have been performed.


## Data-only rehearsal on the existing Docker host

The real six-collection migration now also has a data-only preparation command. Unlike the combined release preparer it requires neither Git nor npm inside the execution container. It accepts only an authorized private version-2 export from the frozen migration backup. It produces a separate validated stage, primary database, backup, restored database and count-only report. Every migrated record, favorite and view-count visibility flag is checked against the verified stage, not just the total row counts. The generated database is NOT a live backend.

With a clean checkout of the Oracle branch, a private operator-owned input directory containing the exported JSON (mode 0600), and a separate private output directory (both mode 0700), the local Docker host can run the checked-out source using its existing Node 22 API image. Mount only those dedicated directories and the Oracle code; no Docker socket, live volumes, credentials or network are needed. For example, from the checkout root on the authorized server:


```sh
image=$(sudo docker inspect --format '{{.Image}}' linkbase-api-git-api-1)
sudo docker run --rm --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --pids-limit 64 --memory 384m --cpus 0.75 \
  --user "$(id -u):$(id -g)" \
  --mount "type=bind,src=$(pwd)/oracle,dst=/app,readonly" \
  --mount "type=bind,src=$HOME/linkbase-private-input,dst=/input,readonly" \
  --mount "type=bind,src=$HOME/linkbase-private-output,dst=/output" \
  --entrypoint node "$image" \
  /app/deploy/core-data-rehearsal.mjs prepare /input/export.json /output/prepared

```

Do not reuse the live application data directory or mount any secret files. The two host directories must already exist, be privately owned by the invoking user, and prepared must not exist. The input export is not to be committed, uploaded to a public repository, or sent in chat. The report flags missing collections, invalid exclusion records and missing engagement sources. A successful rehearsal does not mean the export is current or that the deployment is authorized. No network permissions, running Portainer stack, GAS configuration or production database is changed. Keep the frozen export, check missing-source flags, and perform the existing cutover gates separately.
