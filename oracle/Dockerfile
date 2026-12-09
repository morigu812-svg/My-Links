FROM node:22-bookworm-slim
WORKDIR /app
COPY server.mjs demo-auth.mjs demo-sheets.mjs demo-communications.mjs demo-surveys.mjs demo-entertainment.mjs migration-check.mjs demo-persistence.mjs demo-backup.mjs rehearsal-status.mjs core-store.mjs core-rpc.mjs core-backup.mjs core-recovery.mjs ./
COPY legacy/rehearsal-set.mjs legacy/link-schema.mjs legacy/auxiliary-schema.mjs legacy/engagement-schema.mjs legacy/game-ranking-schema.mjs legacy/world-ranking-schema.mjs legacy/game-save-archive.mjs legacy/world-save-archive.mjs legacy/core-import.mjs legacy/core-engagement.mjs ./legacy/
RUN mkdir -m 0700 /app/data && chown node:node /app/data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","server.mjs"]
