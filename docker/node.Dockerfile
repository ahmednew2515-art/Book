# api وworker: نفس الصورة، والفرق في APP. بنشغّل TypeScript بـtsx من غير خطوة build
# docker build -f docker/node.Dockerfile --build-arg APP=api .
FROM node:22-bookworm-slim
ARG APP=api
ENV NODE_ENV=production
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --prod=false --filter "@booking/${APP}..." --filter @booking/db
WORKDIR /app/apps/${APP}
USER node
CMD ["npm", "run", "--silent", "start"]
