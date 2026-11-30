FROM node:22-alpine AS builder

WORKDIR /usr/app

COPY packages/execution-contracts ./packages/execution-contracts
COPY packages/tsconfig.base.json ./packages/
COPY packages/platform-auth ./packages/platform-auth
COPY packages/file-storage ./packages/file-storage
COPY packages/integration-module ./packages/integration-module
COPY packages/learning-workspace ./packages/learning-workspace
RUN cd packages/platform-auth && npm ci && npm run build
RUN cd packages/file-storage && npm ci && npm run build
RUN cd packages/integration-module && npm ci && npm run build
RUN cd packages/learning-workspace && npm ci && npm run build
COPY platform-api/package*.json ./platform-api/

WORKDIR /usr/app/platform-api

RUN npm ci
COPY platform-api ./
RUN ./node_modules/.bin/tsc -p ../packages/execution-contracts/tsconfig.json

RUN npm run build

FROM node:22-alpine AS platform-api

WORKDIR /usr/app

RUN addgroup -S -g 1001 nodejs && \
    adduser -S -u 1001 eevee -G nodejs

COPY packages/execution-contracts ./packages/execution-contracts
COPY --from=builder /usr/app/packages/platform-auth/package.json ./packages/platform-auth/
COPY --from=builder /usr/app/packages/platform-auth/dist ./packages/platform-auth/dist
COPY --from=builder /usr/app/packages/file-storage/package.json ./packages/file-storage/
COPY --from=builder /usr/app/packages/file-storage/dist ./packages/file-storage/dist
COPY --from=builder /usr/app/packages/integration-module/package.json ./packages/integration-module/
COPY --from=builder /usr/app/packages/integration-module/dist ./packages/integration-module/dist
COPY --from=builder /usr/app/packages/integration-module/integration-manifest.schema.json ./packages/integration-module/
COPY --from=builder /usr/app/packages/learning-workspace/package.json ./packages/learning-workspace/
COPY --from=builder /usr/app/packages/learning-workspace/dist ./packages/learning-workspace/dist
COPY --from=builder /usr/app/packages/learning-workspace/dist-cjs ./packages/learning-workspace/dist-cjs
COPY platform-api/package*.json ./platform-api/

WORKDIR /usr/app/platform-api

RUN npm ci --omit=dev

COPY --from=builder --chown=eevee:nodejs /usr/app/packages/execution-contracts/dist ../packages/execution-contracts/dist
COPY --from=builder --chown=eevee:nodejs /usr/app/platform-api/dist ./dist
COPY --from=builder --chown=eevee:nodejs /usr/app/platform-api/scripts/seeds/python/data ./dist/scripts/seeds/python/data

RUN mkdir -p uploads && chown -R eevee:nodejs uploads

USER eevee

ENTRYPOINT [ "node" ]

CMD [ "dist/src/main" ]
