# Oracle API foundation

Phase 3: isolated health, synthetic preview, optional test authentication and role checks, with a separate GAS test frontend. No existing production files or data are changed. Production authentication, Sheets, link data, chat and existing UI are not implemented.

## Local verification

From the repository root, with Node.js 22:
```sh
node --test oracle/server.test.mjs oracle/demo-auth.test.mjs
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

The GAS preview now has a separate demo login section. Its token is held only in memory. Data remains synthetic; it neither accesses production Sheets nor provides an arbitrary proxy. Real deployment and browser testing are still required.

A branch-scoped GitHub Actions workflow runs the Node 22 test suite on Oracle changes.
