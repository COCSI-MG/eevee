import { test } from "node:test";
import assert from "node:assert/strict";
import { localModuleRewrites } from "./local-routing.mjs";
import { loadIntegrations } from "./load.mjs";
import http from "node:http";
import net from "node:net";
import { parse } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const {
  proxyRequest,
} = require("../front/node_modules/next/dist/server/lib/router-utils/proxy-request.js");
const listen = (server) =>
  new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server.address().port)),
  );

test("Next's existing HTTP proxy preserves auth cookies, Origin and response cookies and overwrites forwarded Host", async (t) => {
  const backend = http.createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    response.writeHead(200, {
      "Content-Type": "application/json",
      "Set-Cookie": [
        "eevee_auth=synthetic; Path=/",
        "eevee_module_espeon=synthetic; Path=/modules/espeon/",
      ],
    });
    response.end(
      JSON.stringify({
        url: request.url,
        cookie: request.headers.cookie,
        origin: request.headers.origin,
        forwardedHost: request.headers["x-forwarded-host"],
        body,
      }),
    );
  });
  const port = await listen(backend);
  t.after(() => {
    backend.closeAllConnections();
    backend.close();
  });
  const frontend = http.createServer((request, response) => {
    void proxyRequest(
      request,
      response,
      parse(
        `http://127.0.0.1:${port}/v1/auth/refresh?returnTo=%2Fclasses`,
        true,
      ),
    ).catch(() => response.destroy());
  });
  const frontPort = await listen(frontend);
  t.after(() => {
    frontend.closeAllConnections();
    frontend.close();
  });
  const origin = `http://127.0.0.1:${frontPort}`;
  const result = await fetch(`${origin}/api/v1/auth/refresh`, {
    method: "POST",
    headers: {
      Cookie: "eevee_refresh=synthetic",
      Origin: origin,
      "X-Forwarded-Host": "attacker.example",
    },
    body: '{"refresh":true}',
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.headers.getSetCookie(), [
    "eevee_auth=synthetic; Path=/",
    "eevee_module_espeon=synthetic; Path=/modules/espeon/",
  ]);
  assert.deepEqual(await result.json(), {
    url: "/v1/auth/refresh?returnTo=/classes",
    cookie: "eevee_refresh=synthetic",
    origin,
    forwardedHost: `127.0.0.1:${frontPort}`,
    body: '{"refresh":true}',
  });
});

test("Next's existing proxy forwards WebSocket upgrades and bidirectional bytes", async (t) => {
  const backend = http.createServer();
  let connection;
  backend.on("upgrade", (request, socket) => {
    connection = socket;
    assert.equal(request.url, "/?session=synthetic");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
    );
    socket.on("data", (bytes) => socket.write(bytes));
  });
  const port = await listen(backend);
  t.after(() => {
    connection?.destroy();
    backend.close();
  });
  const frontend = http.createServer();
  frontend.on("upgrade", (request, socket, head) => {
    void proxyRequest(
      request,
      socket,
      parse(`http://127.0.0.1:${port}/?session=synthetic`, true),
      head,
    ).catch(() => socket.destroy());
  });
  const frontPort = await listen(frontend);
  t.after(() => frontend.close());
  const socket = net.connect(frontPort, "127.0.0.1");
  t.after(() => socket.destroy());
  const reply = new Promise((resolve, reject) => {
    let text = "",
      sent = false;
    socket.setTimeout(4000, () => reject(Error("Upgrade timed out")));
    socket.on("error", reject);
    socket.on("data", (bytes) => {
      text += bytes.toString();
      if (!sent && text.includes("\r\n\r\n")) {
        sent = true;
        socket.write("synthetic-echo");
      }
      if (text.includes("synthetic-echo")) resolve(text);
    });
  });
  socket.write(
    `GET /modules/espeon/ws?session=synthetic HTTP/1.1\r\nHost: localhost:${frontPort}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
  );
  assert.match(await reply, /^HTTP\/1.1 101 /);
});

test("Next routes API/WS before frontend assets, strips ESPEON API prefix and retains app base paths", () => {
  const routes = localModuleRewrites(
    loadIntegrations().entries.map((entry) => ({ ...entry, enabled: true })),
  );
  const destination = (source) =>
    routes.find((route) => route.source === source)?.destination;
  assert.equal(
    destination("/ninetails/api/:path*"),
    "http://127.0.0.1:3100/ninetails/api/:path*",
  );
  assert.equal(
    destination("/modules/espeon/api/:path*"),
    "http://127.0.0.1:3200/:path*",
  );
  assert.equal(
    destination("/modules/espeon/ws/:path*"),
    "http://127.0.0.1:3201/:path*",
  );
  assert.equal(
    destination("/modules/espeon/:path*"),
    "http://127.0.0.1:5173/modules/espeon/:path*",
  );
  assert.equal(
    destination("/modules/learning-exercises/api/:path*"),
    "http://127.0.0.1:3202/modules/learning-exercises/api/:path*",
  );
  assert.ok(
    routes.findIndex((route) => route.source === "/modules/espeon/api/:path*") <
      routes.findIndex((route) => route.source === "/modules/espeon/:path*"),
  );
  assert.deepEqual(
    localModuleRewrites(
      loadIntegrations().entries.map((entry) => ({ ...entry, enabled: false })),
    ),
    [],
  );
});

test("frontend rewrites follow the reviewed local catalog and production keeps ingress-owned routing", async () => {
  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "development";
    const development =
      await import("../front/next.config.mjs?development-test");
    const rewrites = await development.default.rewrites();
    assert.deepEqual(
      rewrites.beforeFiles.map((route) => route.source),
      ["/api/:path*", ...localModuleRewrites(loadIntegrations("local").entries).map(route => route.source)],
    );
    process.env.NODE_ENV = "production";
    const production = await import("../front/next.config.mjs?production-test");
    assert.deepEqual(
      (await production.default.rewrites()).beforeFiles.map(
        (route) => route.source,
      ),
      ["/api/:path*"],
    );
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
