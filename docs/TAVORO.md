# Sign in with Tavoro

CourseForge and Tavoro are a connected suite (decided 2026-11-09). Tavoro is the identity hub:
CourseForge signs people in with Tavoro over a small OpenID Connect code flow (PKCE, HS256
id_token signed with the client secret) and syncs Tavoro's member list every five minutes.

The protocol, the plan for the rest of the suite, and the gotchas live in Tavoro's
[`docs/SUITE.md`](https://github.com/32bitcolor/tavoro/blob/main/docs/SUITE.md).

Here:

- `apps/studio/src/lib/tavoro.ts`: connection key, authorize URL, code redemption and token checks,
  account linking (`accountFor`), member sync (`syncTavoro`, run by `lib/scheduler.ts`).
- `apps/studio/src/app/auth/tavoro/{start,callback}`: the browser side; pending state in the
  encrypted `cf_tavoro` cookie.
- Admin → Settings → Sign in with Tavoro (`saveSettingsAction` section `tavoro`); login page button
  and Tavoro-only mode; sidebar **Tavoro** link.
- Env: `TAVORO_SYNC_MS` (default 300000). `PUBLIC_URL` must be the address Tavoro was given.
- Test: `apps/studio/tests/tavoro.e2e.mjs` (43 checks; Tavoro on :3100, studio on :3300).
- User help: `docs/help/sign-in-with-tavoro.md`.
