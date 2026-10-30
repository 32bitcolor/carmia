import { CORS, authorizationServerMetadata, json } from "@/lib/oauth";

export const GET = () => json(authorizationServerMetadata());
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
