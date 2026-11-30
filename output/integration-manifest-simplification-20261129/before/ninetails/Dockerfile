# syntax=docker/dockerfile:1.7
# Build with the Ninetails directory as the default context and EEVEE as a
# separate named context: --build-context eevee=../eevee
ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS build
ENV NEXT_TELEMETRY_DISABLED=1 PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
WORKDIR /app/ninetails

# Deliberately copy selected shared-package inputs only. Do not COPY the EEVEE
# repository, its node_modules, environment files or the parent Pesquisa tree.
COPY --from=eevee /packages/tsconfig.base.json /app/eevee/packages/tsconfig.base.json
COPY --from=eevee /packages/design-tokens/package.json /packages/design-tokens/package-lock.json /packages/design-tokens/tsconfig.json /app/eevee/packages/design-tokens/
COPY --from=eevee /packages/design-tokens/src /app/eevee/packages/design-tokens/src
COPY --from=eevee /packages/design-tokens/scripts /app/eevee/packages/design-tokens/scripts
COPY --from=eevee /packages/platform-auth/package.json /packages/platform-auth/package-lock.json /packages/platform-auth/tsconfig.json /app/eevee/packages/platform-auth/
COPY --from=eevee /packages/platform-auth/src /app/eevee/packages/platform-auth/src
COPY --from=eevee /packages/learning-module-contracts/package.json /packages/learning-module-contracts/package-lock.json /packages/learning-module-contracts/tsconfig.json /app/eevee/packages/learning-module-contracts/
COPY --from=eevee /packages/learning-module-contracts/src /app/eevee/packages/learning-module-contracts/src
COPY --from=eevee /packages/learning-module-contracts/scripts /app/eevee/packages/learning-module-contracts/scripts
COPY --from=eevee /packages/learning-workspace/package.json /packages/learning-workspace/package-lock.json /packages/learning-workspace/tsconfig.json /app/eevee/packages/learning-workspace/
COPY --from=eevee /packages/learning-workspace/src /app/eevee/packages/learning-workspace/src
COPY --from=eevee /packages/platform-ui/package.json /packages/platform-ui/package-lock.json /packages/platform-ui/tsconfig.json /app/eevee/packages/platform-ui/
COPY --from=eevee /packages/platform-ui/src /app/eevee/packages/platform-ui/src
COPY --from=eevee /packages/platform-ui/scripts /app/eevee/packages/platform-ui/scripts

COPY package.json package-lock.json .npmrc ./
COPY scripts/build-shared.mjs ./scripts/build-shared.mjs
RUN npm run build:shared \
 && npm ci --ignore-scripts --no-audit --no-fund
COPY next.config.mjs tsconfig.json next-env.d.ts ./
COPY src ./src
RUN npm run build

FROM ${NODE_IMAGE} AS production-dependencies
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
WORKDIR /app/ninetails
# Preserve file: dependency layout, including the symlink targets, without
# carrying shared-package development tools or source into the runtime image.
COPY --from=build /app/eevee/packages/design-tokens/package.json /app/eevee/packages/design-tokens/package.json
COPY --from=build /app/eevee/packages/design-tokens/dist /app/eevee/packages/design-tokens/dist
COPY --from=build /app/eevee/packages/platform-auth/package.json /app/eevee/packages/platform-auth/package.json
COPY --from=build /app/eevee/packages/platform-auth/dist /app/eevee/packages/platform-auth/dist
COPY --from=build /app/eevee/packages/learning-module-contracts/package.json /app/eevee/packages/learning-module-contracts/package.json
COPY --from=build /app/eevee/packages/learning-module-contracts/dist /app/eevee/packages/learning-module-contracts/dist
COPY --from=build /app/eevee/packages/learning-module-contracts/integration-manifest.schema.json /app/eevee/packages/learning-module-contracts/integration-manifest.schema.json
COPY --from=build /app/eevee/packages/learning-workspace/package.json /app/eevee/packages/learning-workspace/package.json
COPY --from=build /app/eevee/packages/learning-workspace/dist /app/eevee/packages/learning-workspace/dist
COPY --from=build /app/eevee/packages/platform-ui/package.json /app/eevee/packages/platform-ui/package.json
COPY --from=build /app/eevee/packages/platform-ui/dist /app/eevee/packages/platform-ui/dist
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM ${NODE_IMAGE} AS application
COPY --from=eevee /LICENSE /app/eevee/LICENSE
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOST=0.0.0.0 PORT=3100 \
    NINETAILS_GATEWAY_PORT=3101 NINETAILS_DATABASE=/var/lib/ninetails/ninetails.sqlite
WORKDIR /app/ninetails
COPY --from=production-dependencies /app /app
COPY --from=build /app/ninetails/.next ./.next
COPY --from=build /app/ninetails/src/server ./src/server
COPY server.mjs next.config.mjs ./
RUN mkdir -p /var/lib/ninetails /app/ninetails/.next/cache \
 && chown -R 1000:1000 /var/lib/ninetails /app/ninetails/.next/cache
USER 1000:1000
EXPOSE 3100 3101
STOPSIGNAL SIGTERM
CMD ["node", "server.mjs"]
