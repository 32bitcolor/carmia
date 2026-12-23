import { ConfirmButton } from "@/components/ConfirmButton";
import { RevokeToken } from "@/components/RevokeToken";
import Link from "next/link";
import { AdminShell, ago } from "@/components/admin/AdminShell";
import { LtiUrl } from "@/components/admin/LtiForms";
import { GatewayClientForm } from "@/components/admin/SsoForms";
import { PUBLIC_URL } from "@/lib/public-url";
import { deleteGatewayClientAction } from "../sso-actions";
import { requireOwner } from "@/lib/auth";
import { prisma, rootPrisma } from "@/lib/db";
import { orgSettings } from "@/lib/org";

export const metadata = { title: "AI access · Admin" };

export default async function AiAdmin() {
  const user = await requireOwner();
  const now = new Date();
  const [org, tokens, gateways] = await Promise.all([
    orgSettings(),
    prisma.apiToken.findMany({
      where: { kind: { not: "REFRESH" }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      orderBy: [{ lastUsedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      include: { user: { select: { name: true, email: true, disabledAt: true, memberships: { where: { orgId: user.orgId }, select: { role: true, disabledAt: true } } } }, client: { select: { name: true } } },
    }),
    rootPrisma.oAuthClient.findMany({ where: { secretHash: { not: null }, orgId: user.orgId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, redirectUris: true, createdAt: true } }),
  ]);
  // One row per OAuth connection (its short-lived access tokens collapse into one).
  // Whoever can still connect through a gateway, including those whose hour-long token has run out (they renew it).
  const via = await prisma.apiToken.findMany({ where: { clientId: { in: gateways.map((g) => g.id) } }, distinct: ["userId", "clientId"], select: { clientId: true } });
  const through = (clientId: string) => via.filter((t) => t.clientId === clientId).length;
  const seen = new Set<string>();
  const rows = tokens.filter((t) => {
    const k = t.clientId ? `${t.userId}:${t.clientId}` : t.id;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return (
    <AdminShell
      user={user}
      active="ai"
      title="AI access"
      intro="Every AI assistant connected to this Carmia (Claude, ChatGPT, Claude Code and other MCP clients) and the personal tokens behind them. Assistants act with their member's role."
    >
      <div className={`card flex flex-wrap items-center justify-between gap-3 p-4 ${org.aiEnabled ? "" : "border-amber-300 bg-amber-50"}`}>
        <p className="text-sm">
          AI assistants are <strong>{org.aiEnabled ? "allowed" : "turned off"}</strong>
          {org.aiEnabled && !org.aiViewerAccess && " (not for viewers)"}.
        </p>
        <Link href="/admin/settings" className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]">
          Change in Settings
        </Link>
      </div>
      <div className="card relative overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">AI connections and tokens</caption>
          <thead className="border-b border-line bg-canvas text-left text-[12px] font-semibold text-ink-2">
            <tr>
              <th scope="col" className="px-4 py-2.5">Connection</th>
              <th scope="col" className="px-4 py-2.5">Member</th>
              <th scope="col" className="px-4 py-2.5">Created</th>
              <th scope="col" className="px-4 py-2.5">Last used</th>
              <th scope="col" className="px-4 py-2.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className="border-b border-line last:border-0">
                <td className="px-4 py-3">
                  <p className="font-medium">{t.client?.name ?? t.name}</p>
                  <p className="text-[12px] text-ink-3">{t.clientId ? "Connected app (OAuth)" : `Personal token ${t.prefix}…`}</p>
                </td>
                <td className="px-4 py-3 text-ink-2">
                  {t.user.name} <span className="text-ink-3">· {(t.user.memberships[0]?.role ?? "VIEWER").toLowerCase()}</span>
                  {(t.user.disabledAt || t.user.memberships[0]?.disabledAt) && <span className="ml-1.5 rounded-full bg-red-50 px-1.5 text-[11px] font-semibold text-red-800">suspended</span>}
                </td>
                <td className="px-4 py-3 text-ink-2">{ago(t.createdAt)}</td>
                <td className="px-4 py-3 text-ink-2">{ago(t.lastUsedAt)}</td>
                <td className="px-4 py-3 text-right">
                  <RevokeToken id={t.id} name={t.client?.name ?? t.name} app={!!t.clientId} owner={t.user.name} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-ink-3">
                  No AI assistants are connected.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="card p-5">
        <h2 className="text-[15px] font-semibold">MCP gateways</h2>
        <p className="mt-1 text-sm text-ink-2">
          Gateways such as JumpCloud’s AI Gateway put Carmia behind your identity provider: people connect their AI client to the gateway, and the gateway connects to Carmia as each of them. Use this server URL; the gateway finds the OAuth endpoints itself, or registers a client of its own if it can.
        </p>
        <div className="mt-3">
          <LtiUrl label="MCP server URL" value={`${PUBLIC_URL}/mcp`} />
          <LtiUrl label="Authorization URL" value={`${PUBLIC_URL}/oauth/authorize`} />
          <LtiUrl label="Token URL" value={`${PUBLIC_URL}/oauth/token`} />
        </div>
        {gateways.length > 0 && (
          <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
            {gateways.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{c.name}</p>
                  <p className="truncate text-[12px] text-ink-3">
                    Client ID <span className="font-mono">{c.id}</span> · added {ago(c.createdAt)} · {c.redirectUris.join(", ")}
                  </p>
                </div>
                <ConfirmButton label="Remove" ariaLabel={`Remove ${c.name}`} className="btn-ghost h-8 px-2.5 text-[12.5px] text-red-700 hover:bg-red-50" title={`Remove ${c.name}?`} confirm="Remove gateway" action={deleteGatewayClientAction} fields={{ id: c.id }}>
                  <p>
                    {through(c.id) ? `${through(c.id) === 1 ? "One person who connects" : `The ${through(c.id)} people who connect`} an AI assistant through this gateway ${through(c.id) === 1 ? "is" : "are"} disconnected at once.` : "Nobody can connect an AI assistant through this gateway any more."}
                  </p>
                  <p>This can&apos;t be undone. To use the gateway again, add it here for a new client ID and secret, put those into the gateway, and have everyone connect again.</p>
                </ConfirmButton>
              </li>
            ))}
          </ul>
        )}
      </div>
      <GatewayClientForm />
    </AdminShell>
  );
}
