/**
 * CourseForge collaboration server: real-time Yjs sync for course documents.
 *
 * - One Yjs document per course; the document name is the course id.
 * - Clients authenticate with a short-lived token minted by the studio
 *   (HS256, COLLAB_SECRET) that names the course and the user's role.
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

interface Context {
  userId: string;
  name: string;
  role: "OWNER" | "EDITOR" | "VIEWER";
}

const server = new Server<Context>({
  port: PORT,
  name: "courseforge-collab",
  debounce: 1500,
  maxDebounce: 8000,
  quiet: true,

  async onAuthenticate({ token, documentName, connectionConfig }) {
    const { payload } = await jwtVerify(token, secret, { audience: "collab", issuer: "studio" });
    if (payload.course !== documentName) throw new Error("Token is for a different course");
    const role = payload.role as Context["role"];
    if (role === "VIEWER") connectionConfig.readOnly = true;
    return { userId: String(payload.sub), name: String(payload.name ?? ""), role } satisfies Context;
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
console.log(`collab listening on :${PORT}`);

// Persist everything before exit (docker stop sends SIGTERM).
for (const sig of ["SIGTERM", "SIGINT"] as const)
  process.on(sig, async () => {
    await server.destroy();
    await db.end();
    process.exit(0);
  });

export { Y };
