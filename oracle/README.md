# Oracle API foundation

Phase 2: isolated health endpoints and a public synthetic preview endpoint, with a separate GAS HTML Service test frontend in `gas/`. No existing production files or data are changed. No production authentication, link data, chat or proxy capabilities are implemented.

## Local verification

From the repository root, with Node.js 22:
```sh
node --test oracle/server.test.mjs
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
