import { CORS, json, protectedResourceMetadata } from "@/lib/oauth";

export const GET = () => json(protectedResourceMetadata());
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
