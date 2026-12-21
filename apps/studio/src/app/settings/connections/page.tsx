import { AppShell } from "@/components/AppShell";
import { TerminalSetup } from "@/components/TerminalSetup";
import { CopyButton } from "@/components/CopyButton";
import { TokenForm } from "@/components/TokenForm";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PUBLIC_URL } from "@/lib/public-url";
import { revokeTokenAction } from "../../actions";

export const metadata = { title: "AI connections" };

function ago(d: Date | null) {
  if (!d) return "never";
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return d.toLocaleDateString();
}

export default async function ConnectionsPage() {
  const user = await requireUser();
  const mcpUrl = `${PUBLIC_URL}/mcp`;
  const tokens = await prisma.apiToken.findMany({ where: { userId: user.id, kind: { in: ["PERSONAL", "OAUTH"] } }, orderBy: { createdAt: "desc" }, include: { client: true } });
  // One row per OAuth app (the newest access token), plus each personal token.
  const seen = new Set<string>();
  const rows = tokens.filter((t) => (t.clientId ? (seen.has(t.clientId) ? false : (seen.add(t.clientId), true)) : true));
  return (
    <AppShell user={user} active="connections">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">AI connections</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            Let Claude, ChatGPT and other AI assistants build and edit courses for you through the Model Context Protocol (MCP). They act with your permissions, and their edits appear live in the editor.
          </p>
        </div>

        <div className="card space-y-3 p-5">
          <h2 className="text-[15px] font-semibold">Connect Claude.ai or ChatGPT</h2>
          <p className="text-sm text-ink-2">Add a custom connector with this URL. You’ll be asked to sign in to Carmia and approve access.</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-canvas px-2.5 py-1.5 font-mono text-[13px]">{mcpUrl}</code>
            <CopyButton text={mcpUrl} />
          </div>
          <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-2">
            <li>Claude: Settings → Connectors → Add custom connector → paste the URL.</li>
            <li>ChatGPT: Settings → Apps &amp; Connectors → Advanced → Developer mode → Create → paste the URL (OAuth).</li>
          </ul>
        </div>

        <TerminalSetup mcpUrl={mcpUrl} />

        <TokenForm mcpUrl={mcpUrl} />

        <div className="card relative overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Your connections</caption>
            <thead className="border-b border-line bg-canvas text-left text-[12px] font-semibold text-ink-2">
              <tr>
                <th scope="col" className="px-4 py-2.5">Name</th>
                <th scope="col" className="px-4 py-2.5">Type</th>
                <th scope="col" className="px-4 py-2.5">Last used</th>
                <th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-ink-2">No connections yet.</td>
                </tr>
              )}
              {rows.map((t) => (
                <tr key={t.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {t.client?.name ?? t.name} <span className="ml-1 font-mono text-[12px] text-ink-2">{t.clientId ? "" : `${t.prefix}…`}</span>
                  </td>
                  <td className="px-4 py-3 text-ink-2">{t.clientId ? "Connected app (OAuth)" : "Personal token"}</td>
                  <td className="px-4 py-3 text-ink-2">{ago(t.lastUsedAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <form action={revokeTokenAction}>
                      <input type="hidden" name="id" value={t.id} />
                      <button className="btn-ghost h-8 px-2.5 text-[12.5px] text-red-700 hover:bg-red-50" aria-label={`Revoke ${t.client?.name ?? t.name}`}>
                        Revoke
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </AppShell>
  );
}
