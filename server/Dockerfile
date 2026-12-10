# API Deberts Notes: Node (запускает .ts напрямую) + SQLite-файл в томе /data.
FROM node:22-slim

ENV NODE_ENV=production \
    PORT=8787 \
    DB_PATH=/data/deberts.sqlite \
    NODE_NO_WARNINGS=1

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY migrations ./migrations

RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "src/main.ts"]
