"use client";

import { Terminal } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CopyButton } from "./TokenForm";

/** A command or config snippet with a Copy button. */
function Snippet({ code, label }: { code: string; label: string }) {
  return (
    <div className="flex items-start gap-2">
      <pre aria-label={label} className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[12.5px] leading-relaxed text-ink">
        {code}
      </pre>
      <CopyButton text={code} />
    </div>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent/10 text-[12px] font-bold text-accent" aria-hidden>
        {n}
      </span>
      <div className="min-w-0 flex-1 space-y-2 pt-0.5 text-[13.5px] text-ink-2">{children}</div>
    </li>
  );
}

const TOOLS = [
  { id: "claude", label: "Claude Code" },
  { id: "codex", label: "Codex" },
] as const;

/**
 * Setting up CourseForge's MCP server in a terminal-based assistant (Claude Code or
 * OpenAI's Codex CLI): sign in with the browser (OAuth), or use a personal token.
 */
export function TerminalSetup({ mcpUrl }: { mcpUrl: string }) {
  const [tool, setTool] = useState<(typeof TOOLS)[number]["id"]>("claude");
  return (
    <section className="card space-y-4 p-5" aria-labelledby="terminal-setup">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="terminal-setup" className="flex items-center gap-2 text-[15px] font-semibold">
            <Terminal size={16} aria-hidden /> Connect from the terminal: Claude Code or Codex
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">Run these in your terminal. Signing in with your browser is easiest; a personal token suits machines without a browser and scripts.</p>
        </div>
        <div role="tablist" aria-label="Assistant" className="flex rounded-lg bg-black/[0.05] p-0.5">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tool === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => setTool(t.id)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                const next = TOOLS[(TOOLS.findIndex((x) => x.id === tool) + 1) % TOOLS.length]!.id;
                setTool(next);
                document.getElementById(`tab-${next}`)?.focus();
              }}
              tabIndex={tool === t.id ? 0 : -1}
              className={`h-8 rounded-md px-3 text-[13px] font-semibold transition ${tool === t.id ? "bg-white text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tool === "claude" ? (
        <div role="tabpanel" id="panel-claude" aria-labelledby="tab-claude" className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-3">
            <h3 className="text-[13.5px] font-semibold text-ink">Sign in with your browser (recommended)</h3>
            <ol className="space-y-3">
              <Step n={1}>
                <p>Add CourseForge for all your projects:</p>
                <Snippet label="Claude Code: add CourseForge" code={`claude mcp add --transport http --scope user courseforge ${mcpUrl}`} />
              </Step>
              <Step n={2}>
                <p>
                  Start <code className="font-mono text-[12.5px]">claude</code>, type <code className="font-mono text-[12.5px]">/mcp</code>, choose <strong>courseforge</strong> and <strong>Authenticate</strong>. Sign in to CourseForge in the browser that opens and approve access. (Or run{" "}
                  <code className="font-mono text-[12.5px]">claude mcp login courseforge</code>.)
                </p>
              </Step>
              <Step n={3}>
                <p>
                  Check it: <code className="font-mono text-[12.5px]">claude mcp list</code> shows courseforge as connected. Then ask, for example, “List my CourseForge courses”.
                </p>
              </Step>
            </ol>
          </div>
          <div className="space-y-3">
            <h3 className="text-[13.5px] font-semibold text-ink">Or use a personal token</h3>
            <ol className="space-y-3">
              <Step n={1}>
                <p>Create a token under <strong>Personal token</strong> below and copy it.</p>
              </Step>
              <Step n={2}>
                <p>Add CourseForge with the token (replace YOUR_TOKEN):</p>
                <Snippet label="Claude Code: add CourseForge with a token" code={`claude mcp add --transport http --scope user courseforge ${mcpUrl} \\\n  --header "Authorization: Bearer YOUR_TOKEN"`} />
              </Step>
            </ol>
            <p className="text-[12.5px] text-ink-3">
              <code className="font-mono">--scope user</code> makes CourseForge available in every project. Use <code className="font-mono">--scope project</code> to share it with your team through the project’s <code className="font-mono">.mcp.json</code> (each person signs in as themselves; never commit a token).
            </p>
          </div>
        </div>
      ) : (
        <div role="tabpanel" id="panel-codex" aria-labelledby="tab-codex" className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-3">
            <h3 className="text-[13.5px] font-semibold text-ink">Sign in with your browser (recommended)</h3>
            <ol className="space-y-3">
              <Step n={1}>
                <p>Add CourseForge to Codex:</p>
                <Snippet label="Codex: add CourseForge" code={`codex mcp add courseforge --url ${mcpUrl}`} />
              </Step>
              <Step n={2}>
                <p>Sign in to CourseForge in the browser that opens and approve access:</p>
                <Snippet label="Codex: sign in" code="codex mcp login courseforge" />
                <p className="text-[12.5px] text-ink-3">
                  No browser on this machine? Add <code className="font-mono">--no-browser</code> and open the link it prints on another device.
                </p>
              </Step>
              <Step n={3}>
                <p>
                  Check it: <code className="font-mono text-[12.5px]">codex mcp list</code> shows courseforge. Then ask Codex, for example, “List my CourseForge courses”.
                </p>
              </Step>
            </ol>
          </div>
          <div className="space-y-3">
            <h3 className="text-[13.5px] font-semibold text-ink">Or use a personal token</h3>
            <ol className="space-y-3">
              <Step n={1}>
                <p>
                  Create a token under <strong>Personal token</strong> below, and put it in an environment variable (for example in your shell profile):
                </p>
                <Snippet label="Codex: token environment variable" code={`export COURSEFORGE_TOKEN="YOUR_TOKEN"`} />
              </Step>
              <Step n={2}>
                <p>
                  Add CourseForge to <code className="font-mono text-[12.5px]">~/.codex/config.toml</code>:
                </p>
                <Snippet label="Codex: config.toml" code={`[mcp_servers.courseforge]\nurl = "${mcpUrl}"\nbearer_token_env_var = "COURSEFORGE_TOKEN"`} />
              </Step>
            </ol>
            <p className="text-[12.5px] text-ink-3">Codex reads the token from the environment, so it never sits in the config file.</p>
          </div>
        </div>
      )}

      <p className="border-t border-line pt-3 text-[12.5px] text-ink-3">
        Assistants act as you, with your role: they see the courses you can open and change only what you can edit. Disconnect any time with <strong>Revoke</strong> below.
      </p>
    </section>
  );
}
