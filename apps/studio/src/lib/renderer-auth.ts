import "server-only";

/**
 * What the studio shows the renderer to be let in: a secret only the two of them share. The renderer opens other
 * people's websites, so it never holds INTERNAL_SECRET, which can add owners (app/api/internal/orgs). An install
 * whose compose file is older than RENDERER_SECRET still gives both of them INTERNAL_SECRET, and keeps working.
 */
export const rendererHeaders = () => ({ "content-type": "application/json", "x-internal-secret": process.env.RENDERER_SECRET || process.env.INTERNAL_SECRET || "" });
