/**
 * Carmia collaboration server: real-time Yjs sync for course documents.
 *
 * - One Yjs document per course; the document name is the course id.
 * - Clients authenticate with a short-lived token minted by the studio
 *   (HS256, COLLAB_SECRET) that names the course and the user's role.
 * - Open connections are asked for a new token every RECHECK_MS. The studio only mints one while the person is still
 *   signed in and may still open the course, so someone who is suspended, signed out or no longer has access is
 *   disconnected within about a minute instead of keeping whatever they had when they opened it.
 * - Documents load from and persist to Postgres ("Course"."yjsState"), debounced.
 */
import { Database } from "@hocuspocus/extension-database";
import { Server } from "@hocuspocus/server";
import { jwtVerify } from "jose";
import pg from "pg";
import * as Y from "yjs";

const PORT = Number(process.env.PORT ?? 3200);
const secret = new TextEncoder().encode(process.env.COLLAB_SECRET ?? "");
if (secret.length < 32) throw new Error("COLLAB_SECRET must be set (32+ chars)");

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

/** How often an open connection must show a new token, and how long it has to answer. */
const RECHECK_MS = Number(process.env.COLLAB_RECHECK_MS ?? 20_000);
const ANSWER_MS = RECHECK_MS * 2;

interface Context {
  userId: string;
  name: string;
  role: "OWNER" | "EDITOR" | "VIEWER";
  /** When the token they connected with was made. */
  iat: number;
}

const verify = async (token: string, course: string) => {
  const { payload } = await jwtVerify(token, secret, { audience: "collab", issuer: "studio" });
  if (payload.course !== course) throw new Error("Token is for a different course");
  return payload;
};

/** When each open connection last showed a new token, and when that token was made (an older one isn't an answer). */
const shown = new WeakMap<object, { at: number; iat: number }>();

const server = new Server<Context>({
  port: PORT,
  name: "carmia-collab",
  debounce: 1500,
  maxDebounce: 8000,
  quiet: true,

  async onAuthenticate({ token, documentName, connectionConfig }) {
    const payload = await verify(token, documentName);
    const role = payload.role as Context["role"];
    if (role === "VIEWER") connectionConfig.readOnly = true;
    return { userId: String(payload.sub), name: String(payload.name ?? ""), role, iat: payload.iat ?? 0 } satisfies Context;
  },

  async onTokenSync({ token, documentName, connection, context }) {
    const payload = await verify(token, documentName);
    if (String(payload.sub) !== context.userId) throw new Error("Token is for someone else");
    const before = shown.get(connection);
    const iat = payload.iat ?? 0;
    if (iat <= (before?.iat ?? context.iat)) return; // the same token again: the clock keeps running
    shown.set(connection, { at: Date.now(), iat });
    // Access may have changed either way since they opened the course.
    connection.readOnly = payload.role === "VIEWER";
  },

  extensions: [
    new Database({
      async fetch({ documentName }) {
        const r = await db.query<{ yjsState: Buffer }>('SELECT "yjsState" FROM "Course" WHERE id = $1', [documentName]);
        if (!r.rows[0]) throw new Error(`No course ${documentName}`);
        return new Uint8Array(r.rows[0].yjsState);
      },
      async store({ documentName, state, document }) {
        const title = (document.getMap("course").get("title") as string | undefined) ?? "Untitled course";
        await db.query('UPDATE "Course" SET "yjsState" = $1, title = $2, "updatedAt" = now() WHERE id = $3', [state, title, documentName]);
      },
    }),
  ],
});

await server.listen();
setInterval(() => {
  const now = Date.now();
  for (const document of server.hocuspocus.documents.values())
    for (const connection of document.getConnections()) {
      const last = shown.get(connection);
      if (!last) shown.set(connection, { at: now, iat: connection.context.iat ?? 0 });
      else if (now - last.at > ANSWER_MS) {
        connection.close({ code: 4401, reason: "Access ended" });
        continue;
      }
      connection.requestToken();
    }
}, RECHECK_MS).unref();
console.log(`collab listening on :${PORT}`);

// Persist everything before exit (docker stop sends SIGTERM).
for (const sig of ["SIGTERM", "SIGINT"] as const)
  process.on(sig, async () => {
    await server.destroy();
    await db.end();
    process.exit(0);
  });

export { Y };
