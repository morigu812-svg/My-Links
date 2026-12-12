# LINK BASE: Render 配信振り分け (production opt-in)

本番公開時は先に配信先6件の受信ページを確認し、ルーターの ROUTER_ENTRY_ORIGINS に https://my-links-test.onrender.com,https://my-links-phdf.onrender.com,https://my-links-fzej.onrender.com を設定する。入口2件のみ LINK_BASE_PRODUCTION_ROUTING=1 で npm run build を実行し dist を配信する。解除は変数を削除して再ビルド。直接ログインは各入口の /?routing=local を使う。

`routing-live.html` is the opt-in entry. The test site's normal root opens the routing entry first; main branch, production services, GAS and database remain unchanged by this test change. The entry never redirects to a GAS URL. Only `https://link-base1.onrender.com` through `https://link-base6.onrender.com` are eligible.

## Test deployment

The existing static-site build cannot hold a private API key or run the runtime. Use a dedicated Node.js 22+ service on **test**, or run the router locally for development. Start command: `node routing/server.cjs`. No npm dependencies are required. Configure these **server environment variables in the service dashboard, not in this repository or browser**:

- `RENDER_ROUTER_API_KEYS`: comma-separated Render API keys with access to the existing authorized workspaces (a single key can be configured as `RENDER_API_KEY`). Do not send keys in chat, expose them in static builds, or create additional workspaces to evade provider limits.
- `ROUTER_WORKSPACE_BUDGETS_GB`: JSON object mapping the authorized Render workspace IDs to the agreed monthly outbound bandwidth budgets, e.g. `{"tea-example":5}` (placeholder; replace with actual workspace IDs). A workspace is not assumed to have a separate free entitlement merely because it has a service URL. Configure only workspaces that you are entitled to use for this purpose.
- `ROUTER_PUBLIC_ORIGIN`: exact HTTPS origin of the router service, without any path, query or fragment.
- `ROUTER_ENTRY_ORIGINS`: default `https://my-links-test.onrender.com`. Keep the two existing production entry URLs disabled until explicitly approved for production.
- `ROUTER_RESERVE_GB`: optional reserve, default 0.5 GB, to account for delayed metrics.

For the static **test** site, set only `ROUTER_PUBLIC_ORIGIN` to the router origin and run the existing `npm run build`. This writes only the public router origin to `dist/routing-config.js`. Never set or publish the API key on a static site. Open `/routing-live.html` on the test site, or the router service root. The health endpoint `/health` reports whether key/budget settings are present, not whether the APIs returned data.

## Selection and billing accuracy

The runtime enumerates services within explicitly configured workspaces using Render's official API, retrieves hourly bandwidth amounts from the start of the current UTC month, estimates workspace headroom from their combined usage, checks the candidate service and its root URL, and selects the largest eligible remaining budget. Bandwidth results are coalesced and cached for five minutes. Migration requests recheck eligible receivers every 15 seconds without refreshing bandwidth metrics. Receiver readiness is included in safe diagnostics. Stale, missing, ambiguous or unavailable usage data and unavailable targets are not treated as zero. Reserve and cache settings do not override provider suspension or usage enforcement.

Render usage data is delayed by roughly an hour. The service-level API is not the authoritative invoice total: billing for deleted resources, other resource types and other account activity may differ. Compare the estimates against each workspace's Billing dashboard before relying on them. There is no guarantee of exact remaining allowance; do not operate near a quota threshold. Follow the provider's workspace and free-service rules.

Official documentation: https://api-docs.render.com/reference/get-bandwidth ; https://api-docs.render.com/reference/list-services ; https://render.com/docs/service-metrics ; https://render.com/docs/outbound-bandwidth .

## Data continuity

Existing accounts rely on the visitor browser ID and the matching private-chat identity secret in localStorage, with an expiring visitor session in sessionStorage. A target must serve the matching receiver and public router configuration before the entry offers migration.

On the migration page, the user approves moving the visitor identity and supported settings. Web Crypto encrypts the allowlisted data with AES-GCM. The relay keeps only ciphertext in memory for 90 seconds; it issues a single-use random code bound to the selected origin. The decryption key and one-use code travel in the URL fragment (not sent as part of HTTP requests), are removed from the receiver's history entry before redemption, and are not passed to the normal application URL. The destination restores the original visitor identity pair and valid visitor session only when no conflicting identity exists, then the original application authenticates normally. The relay cannot access plaintext credentials. V2 automatically carries allowlisted game saves and non-credential preferences, visitor-specific history and ordering with consent, validated music playlists from the known IndexedDB store, and a bounded public-cache manifest. Private visitor identity and playlists require consent; visitors may opt in to 30 days of automatic identity handoff from the same entry, and can revoke it with `/routing-live.html?resetConsent=1`. Conflicting local data is retained, read markers are merged, and best scores/history use the newer/larger number. The receiver re-fetches only trusted public assets from its own origin with credentials omitted; it does not copy executable bytes or HTTP cache contents across origins. Admin/super-admin credentials, other sites' storage, HttpOnly cookies, arbitrary databases, and unknown keys are never copied. The encrypted relay is size bounded and retains only ciphertext. Shared backend data should remain accessible if both deployments use the same existing backend and the same validated identity. No access checks are disabled.

V3 selects the highest-headroom eligible receiver when any personal saved data exists. A destination that remains eligible is accepted even if a refresh changes its ranking. If no compatible receiver is available, the entry keeps saved data on the original site and offers the local page. Only a public-cache-only or empty entry may route to an ordinary destination. V3 also supports the verified local score counters, Floppy 2048 history and level counts, and versioned virtual saves for city, race, life, voxel, factory and quarry. Existing same-identity virtual saves use the newer timestamp, scores use max, and conflicting settings remain intact. Virtual wallet and ranking credentials are not copied because they can duplicate balances or credentials. Changes on a prior, different origin are not automatically visible to the entry; cross-origin ongoing synchronization is a separate feature. The existing source data is never deleted. To test the encrypted handoff, deploy the receiver files from test and the matching public router configuration on a separately approved test destination; do not switch production services to test merely for this check.

## Verification

`node --test tests/render-router.cjs tests/render-router-handoff.cjs` or `npm test` exercises metric parsing, destination eligibility, sorting, client storage validation, encrypted one-time transfer and receiver selection. The handoff integration uses fake metrics and synthetic visitor data with a real local HTTP server and Node Web Crypto, never live user data or Render API keys. Live API access, actual workspace billing comparisons, Render deployment, and end-to-end Safari/other browser login handoff require configured credentials and test receiver deployment. The application is not activated merely by merging the source files.

## Main parity (2026-12-12)
The test application uses the main branch's deployed GAS endpoint and application source. Only the test entry redirect, receiver/cache integration, public router build configuration, and routing tests/diagnostic are retained as overlays. Previous test-only changes remain in Git history. A session issued by an older GAS deployment may require reauthentication; the existing backend authorization remains authoritative. No GAS deployment or database is changed by this source synchronization.


## V4 cache continuity

The compatible receiver version is 4. Transfer now includes verified legacy/native Suika and Pacman saves and import queues, the seasonal-emoji preference, ranking display name (not ranking credentials or pending submissions), same-browser warning acknowledgement, and the existing registration UI marker. Unicode MP3 filenames are supported when they are safe relative paths. Public cache hints are capped at 512; the receiver fetches eligible files from its own origin with MIME checks and revalidates code. Remaining files are fetched normally when needed; browser HTTP caches, external-origin caches and private response bodies cannot be copied directly.

The plaintext limit is 2 MB, with optional browser gzip compression before encryption and the existing 512 KB encrypted-input/700 KB base64 relay limit. Decompression is bounded at 2 MB. If valid supported state cannot fit, the user stays on or can return to the original site rather than silently losing individual records. Original data is never deleted. Existing destination conflicts remain protected. Admin credentials, push subscription/revocation keys, virtual wallet, multiplayer and ranking identity secrets, pending score submissions, unknown keys and browser-inaccessible storage remain excluded. No permanent cross-origin synchronization is added. Deploy receiver V4 and verify real device transfer before production activation.


Latest main presentation changes are retained, including the 13 wallpaper choices and current public asset versions. Routing and all prior regression fixes remain in test.
