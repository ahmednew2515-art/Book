# مواقع زجاج وطري وصافي (Next standalone). docker build -f docker/web.Dockerfile --build-arg SITE=glass .
FROM node:22-bookworm-slim AS build
ARG SITE=glass
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --filter "@booking/${SITE}..." && pnpm --filter "@booking/${SITE}" build

FROM node:22-bookworm-slim
ARG SITE=glass
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /app/apps/${SITE}/.next/standalone ./
COPY --from=build /app/apps/${SITE}/.next/static ./apps/${SITE}/.next/static
COPY --from=build /app/apps/${SITE}/public ./apps/${SITE}/public
WORKDIR /app/apps/${SITE}
USER node
EXPOSE 3000
CMD ["node", "server.js"]
