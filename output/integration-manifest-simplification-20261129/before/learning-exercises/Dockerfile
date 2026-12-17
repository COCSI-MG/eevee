# Build only this project and reviewed shared packages, never the workspace root.
# docker build --build-context eevee=../eevee -t learning-exercises:local .
FROM node:24-alpine AS builder
WORKDIR /repo/eevee/packages
COPY --from=eevee /packages/tsconfig.base.json ./tsconfig.base.json
COPY --from=eevee /packages/learning-module-contracts ./learning-module-contracts
COPY --from=eevee /packages/design-tokens ./design-tokens
COPY --from=eevee /packages/platform-ui ./platform-ui
RUN cd learning-module-contracts && npm ci --ignore-scripts --no-audit --no-fund && npm run build
RUN cd design-tokens && npm ci --ignore-scripts --no-audit --no-fund && npm run build
RUN cd platform-ui && npm ci --ignore-scripts --no-audit --no-fund && npm run build
WORKDIR /repo/learning-exercises
COPY package*.json .npmrc ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=builder --chown=node:node /repo/learning-exercises/package.json ./package.json
COPY --from=builder --chown=node:node /repo/learning-exercises/next.config.mjs ./next.config.mjs
COPY --from=builder --chown=node:node /repo/learning-exercises/node_modules ./node_modules
COPY --from=builder --chown=node:node /repo/learning-exercises/.next ./.next
COPY --from=builder --chown=node:node /repo/learning-exercises/public ./public
USER node
EXPOSE 3202
CMD ["node","node_modules/next/dist/bin/next","start","--hostname","0.0.0.0","--port","3202"]
