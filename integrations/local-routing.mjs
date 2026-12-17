// Ordinary Next rewrites: no service launcher, listener or process management.
export function localModuleRewrites(entries) {
  return entries
    .filter((entry) => entry.enabled)
    .flatMap(({ moduleDefinition, routing }) => {
      const prefix = moduleDefinition.route.replace(/\/$/, "");
      const { frontendPort, backendPort, websocketPort, preservePrefix } =
        routing;
      const routes = [];
      for (const [suffix, port] of [
        ["api", backendPort],
        ["ws", websocketPort],
      ]) {
        if (port)
          routes.push({
            source: `${prefix}/${suffix}/:path*`,
            // suffix nunca é opcional, só o prefix.
            destination: `http://127.0.0.1:${port}${preservePrefix ? prefix : ""}/${suffix}/:path*`,
          });
      }
      routes.push({
        source: `${prefix}/:path*`,
        destination: `http://127.0.0.1:${frontendPort}${prefix}/:path*`,
      });
      return routes;
    });
}
