/**
 * Carmia operator: the hosted service's private admin app. Creates and manages organizations through the
 * studio's internal API; it has no database of its own. Keep it on a LAN or VPN address (OPERATOR_BIND),
 * never on the public internet. See docs/hosting/operator.md.
 */
import { createServer } from "node:http";
import { StudioClient } from "./api.ts";
import { createApp } from "./app.ts";
import { readSettings } from "./config.ts";

let settings;
try {
  settings = readSettings(process.env);
} catch (e) {
  console.error(`[operator] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
}

const handle = createApp({
  passwordHash: settings.passwordHash,
  secureCookie: settings.secureCookie,
  client: new StudioClient({ baseUrl: settings.studioUrl, secret: settings.secret }),
});
const server = createServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, (req, res) => void handle(req, res));
server.listen(settings.port, settings.host, () => {
  console.info(`[operator] listening on http://${settings.host.includes(":") ? `[${settings.host}]` : settings.host}:${settings.port} (studio ${settings.studioUrl})`);
  if (!settings.secureCookie) console.info("[operator] OPERATOR_SECURE_COOKIE=0: the session cookie works over plain HTTP. Only on a network you trust.");
});
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => server.close(() => process.exit(0)));
