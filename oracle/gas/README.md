# GAS frontend proof (separate project)

This is an isolated connectivity/display test, not the production LINK BASE UI. It reads no production data, supports optional isolated test sign-in, and never forwards traffic to arbitrary URLs.

1. Deploy the Oracle API container through an authorized deployment mechanism and configure a valid HTTPS origin.
2. Create a new standalone Apps Script project (do not replace existing Code.gs).
3. Copy Code.gs and Index.html from this folder. Set the script property ORACLE_API_ORIGIN to the exact HTTPS API origin, without a trailing slash.
4. Deploy as a web app using an access setting appropriate to the authorized test users. Use a dedicated test deployment.
5. Open the page. Copy the displayed iframe Origin into the API server's ALLOWED_ORIGINS configuration as an exact HTTPS origin and restart/redeploy it.
6. Click the connection test. Success means both the health endpoint and synthetic preview endpoint can be read and rendered.

Apps Script HTML Service runs in an iframe. Its actual origin may differ from script.google.com and may change. Do not allow all googleusercontent.com hosts, wildcard origins, null origins, or disable browser security. If a stable approved origin cannot be established, revisit the frontend deployment design.

No API keys, passwords or privileged credentials should be placed in the HTML, script property for this public origin, or GitHub. CORS is not authentication. Existing UI, login/session policy, production Sheets and chat must be migrated separately and verified before any cutover.

For optional authenticated synthetic Sheets data, follow the dedicated test sheet and demo authentication setup in the parent README. Never enter production credentials. The public preview remains independent of Sheets.
