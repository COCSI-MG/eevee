import path from 'node:path';
import { fileURLToPath } from 'node:url';
const frontendDirectory = path.dirname(fileURLToPath(import.meta.url));

const platformApiInternalUrl = (
  process.env.PLATFORM_API_INTERNAL_URL ??
  (process.env.NODE_ENV === "development"
    ? "http://127.0.0.1:3010"
    : "http://platform-api-service:3000")
).replace(/\/$/, "");

const nextConfig = {
  // Local file dependencies live in EEVEE/packages alongside this application.
  turbopack: { root: path.resolve(frontendDirectory, '..') },
  transpilePackages: ['@cocsi-mg/eevee-platform-ui', '@cocsi-mg/eevee-learning-workspace'],
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    APP_ENV: process.env.APP_ENV,
  },
  async rewrites() {
    let modules = [];
    if (process.env.NODE_ENV === "development") {
      const { loadIntegrations } = await import("../integrations/load.mjs");
      const { localModuleRewrites } =
        await import("../integrations/local-routing.mjs");
      modules = localModuleRewrites(
        loadIntegrations("local", { enabledOnly: true }).entries,
      );
    }
    return {
      beforeFiles: [
        {
          source: "/api/:path*",
          destination: `${platformApiInternalUrl}/:path*`,
        },
        ...modules,
      ],
    };
  },
  experimental: { optimizePackageImports: ["lucide-react"], proxyTimeout: 120_000 },
};
export default nextConfig;
