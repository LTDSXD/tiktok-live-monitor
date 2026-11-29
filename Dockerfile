FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build \
    && find apps dist -type f -print0 | sort -z | xargs -0 sha256sum > /tmp/revision-files \
    && sha256sum package-lock.json Dockerfile compose.yaml >> /tmp/revision-files \
    && sha256sum /tmp/revision-files | cut -d ' ' -f 1 > revision.txt

FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3080
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/apps ./apps
COPY --from=build /app/dist ./dist
COPY --from=build /app/revision.txt ./revision.txt
RUN install -d -o node -g node -m 0700 /var/lib/live-monitor
VOLUME ["/var/lib/live-monitor"]
ENV QUOTA_STATE_FILE=/var/lib/live-monitor/quota.json
USER node
EXPOSE 3080
CMD ["node", "apps/server/index.ts"]
