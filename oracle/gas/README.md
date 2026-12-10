# GAS and Oracle API integration status

The external main-site iframe was removed at the operator's request. The current web entry displays an explicit connection-in-progress page, not a working application. The intended architecture is the main UI served by GAS with its authenticated server methods calling the signed Oracle core RPC. Actual backend code installation, private signing configuration, verified data import and activation remain pending. Existing production GAS and main/test branches are unchanged.

# Current GAS web preview (oracle/gas/web)

The active web test uses `web/Code.gs`, which serves the two fixed HTML files in `web/` from the Oracle branch. `web/Index.html` contains the isolated main-derived visitor, administrator and login UI previews with default Liquid Glass (ocean wallpaper). The previews use fictional data; screen selection does not grant any privileges. The diagnostics page is also stopped. No browser-to-Oracle requests, form submissions, production credentials or data writes are enabled. The preview is not a working application migration.

Before reconnecting, the authorized deployment operator must independently confirm the existing Oracle service, HTTPS, and approved client/network access. Do not add alternate access paths to bypass managed-device restrictions. Existing authentication, role checks, approved origins and migration gates must remain in place. No deployment changes are made by these GitHub commits.

Run `node --test oracle/gas-web.test.mjs` from the repository root for loader and UI-bundle regression checks. The tests use mocks only and do not establish live GAS or Oracle connectivity.

---

## Previous isolated Finder demo documentation (not the active web preview)

### GAS frontend proof (separate project)

This is an isolated connectivity/display test, not the production LINK BASE UI. It reads no production data, supports optional isolated test sign-in, and never forwards traffic to arbitrary URLs.

1. Deploy the Oracle API container through an authorized deployment mechanism and configure a valid HTTPS origin.
2. Create a new standalone Apps Script project (do not replace existing Code.gs).
3. Copy Code.gs, Index.html, Finder.html, FinderClient.html and EntertainmentClient.html from this folder. Set the script property ORACLE_API_ORIGIN to the exact HTTPS API origin, without a trailing slash.
4. Deploy as a web app using an access setting appropriate to the authorized test users. Use a dedicated test deployment.
5. Open the deployed URL (the default page is the Finder demo). For connectivity diagnostics, open the same web app URL with ?view=diagnostics. Copy the displayed iframe Origin into the API server's ALLOWED_ORIGINS configuration as an exact HTTPS origin and restart/redeploy it.
6. On the diagnostics page, click the connection test. Success means both the health endpoint and synthetic preview endpoint can be read and rendered.

Apps Script HTML Service runs in an iframe. Its actual origin may differ from script.google.com and may change. Do not allow all googleusercontent.com hosts, wildcard origins, null origins, or disable browser security. If a stable approved origin cannot be established, revisit the frontend deployment design.

No API keys, passwords or privileged credentials should be placed in the HTML, script property for this public origin, or GitHub. CORS is not authentication. Existing UI, login/session policy, production Sheets and chat must be migrated separately and verified before any cutover.

For optional authenticated synthetic Sheets data, follow the dedicated test sheet and demo authentication setup in the parent README. Never enter production credentials. The public preview remains independent of Sheets.

## Finder workspace

The default page is a new, isolated Finder-style test UI based on the existing two-pane layout in index.html and index-page.css. It is not a full port. It supports demo login, sample cards (read-only by default), category and title search, in-memory favorites, theme switching, refresh, loading placeholders and logout. The admin demo also shows the sample count. It exposes no production links, passwords, user records, arbitrary URL forwarding or production write functions. Existing authentication and UI, cross-page navigation, PWA, chat, games, music, notices, attachments and production persistence are separate migration work.

Use separately provisioned test credentials. With demo auth disabled, the Finder cannot log in; the public diagnostic page can still test health and sample preview. The exact HTTPS API origin and actual iframe origin must be configured by the operator. Favorites and sessions are intentionally not persistent. Node CI tests the frontend model and API client with simulated responses, not the live GAS browser environment.

## Optional administrator editing test

Enable DEMO_MUTATIONS=1 on the separate Oracle test API, with demo authentication enabled and Sheets settings omitted. Sign in as the test administrator, add a fictional item, edit its title/category, and confirm deletion. Sign in as a test visitor separately to verify the updated list and absence of editing controls. The read-only Sheets configuration never allows edits. Item edits are temporary unless the separate API is explicitly configured with DEMO_DATA_DIR; in that mode the admin summary displays 永続保存 and item data survives restart. Chats, sessions and favorites remain temporary; notices and surveys can now also use the optional durable collections; no production data is connected. Do not use existing credentials or personal data.

## Optional notices and chat

Set DEMO_COMMUNICATIONS=1 on the isolated Oracle test API (demo authentication required; no Sheets connection). The Finder sidebar shows お知らせ and 全体チャット only for enabled test sessions. Verify an admin can publish a fictional notice, a visitor can read it, both can post fictional plain-text chat messages, and only an admin can delete messages. The active visible panel refreshes on a 10-second interval; it pauses when hidden or closed. Chat posts remain process-local and lost on restart. Notices persist if DEMO_DATA_DIR is configured; the UI displays the storage mode. Do not submit real names, links, credentials or other personal data. Existing production communication features, including approval workflows and persistent private chats, are not ported.

With DEMO_COMMUNICATIONS=1, two separate test browser sessions can explicitly join 個人チャット, select each other's temporary ID, send fictional messages, reply and select emoji reactions. A third session (including an administrator) must not see their conversation. Exit participation explicitly to remove both sides' related private history; logout and session expiry also remove it. Switching away from the panel only stops polling. All data is temporary; no real accounts or personal data are used. Group chats also support replies and reactions.

## Optional survey test

Set DEMO_SURVEYS=1 with demo credentials and without Sheets settings. Sign in as test admin, create a fictional survey, publish it, then sign in in a separate test visitor session and answer. Verify required answers, one submission per session, admin-only results and rejection after closing. Admins can delete drafts after confirmation. The result view displays choice counts and anonymous short-text test answers. Survey definitions and anonymous responses are durable only if DEMO_DATA_DIR is configured, and the UI indicates this mode. Do not use real personal data. The production survey workflow, persistent storage and full Google Forms feature parity remain out of scope.

## Optional games and music test

Include EntertainmentClient.html in the separate GAS project along with Finder.html, FinderClient.html, Index.html and Code.gs. Enable DEMO_ENTERTAINMENT=1 in the isolated API. Verify GAMES and 曲 are visible after demo login. The 2048 test board runs locally using the existing game rule functions; no score is submitted. The other games open their normal authorized existing deployment only if DEMO_GAME_ORIGIN is configured; no access checks are removed. The ten music titles are always shown, while playback requires a rights-cleared HTTPS media origin set by the operator (DEMO_MEDIA_ORIGIN). Confirm manual playback, seek, volume and stopping on panel exit or logout using approved media. No actual audio bytes or production data have been migrated. Browser testing is pending.

## Administrator database inspection

If the isolated API explicitly enables `DEMO_REHEARSAL_DIR`, the Finder administrator collection page includes a 移行用データベース検査 panel. Press 整合性を確認 to view counts and the set creation/check timestamps for nine fictional databases. The server independently checks admin authorization and reports generic errors. The panel clears on logout and is not offered to visitors. It cannot edit, copy or restore any database, and does not show production migration progress. The report may be cached for five seconds; no polling is performed.
