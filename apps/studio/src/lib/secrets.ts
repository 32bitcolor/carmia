import "server-only";
import { sealer } from "./seal";

/**
 * Saved sign-ins and other secrets the studio must read back: app connections, the LMS signing key, the Slack
 * webhook. Changing SESSION_SECRET makes them unreadable. The label is part of the key: don't rename it.
 */
export const { seal, open } = sealer("capture-credentials");
