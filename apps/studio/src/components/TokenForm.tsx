"use client";

import { Check, Copy, KeyRound } from "lucide-react";
import { useActionState, useState } from "react";
import { createTokenAction, type TokenState } from "@/app/actions";

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn-ghost h-8 shrink-0 border border-line bg-white px-2.5 text-[12.5px]" onClick={() => (navigator.clipboard.writeText(text), setDone(true))}>
      {done ? <Check size={14} /> : <Copy size={14} />} {done ? "Copied" : "Copy"}
    </button>
  );
}

export function TokenForm({ mcpUrl }: { mcpUrl: string }) {
  const [state, action, pending] = useActionState<TokenState, FormData>(createTokenAction, undefined);
  const cmd = state?.token ? `claude mcp add --transport http --scope user courseforge ${mcpUrl} --header "Authorization: Bearer ${state.token}"` : "";
  const codex = state?.token ? `export COURSEFORGE_TOKEN="${state.token}"\n\n# ~/.codex/config.toml\n[mcp_servers.courseforge]\nurl = "${mcpUrl}"\nbearer_token_env_var = "COURSEFORGE_TOKEN"` : "";
  return (
    <div className="card p-5">
      <h2 className="text-[15px] font-semibold">Personal token (Claude Code, Codex, scripts)</h2>
      <p className="mt-1 text-sm text-ink-2">A token acts as you, with your role. Treat it like a password.</p>
      <form action={action} className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <label className="label" htmlFor="t-name">Name</label>
          <input className="field" id="t-name" name="name" placeholder="Claude Code on my laptop" />
        </div>
        <button className="btn-primary h-10" disabled={pending}>
          <KeyRound size={16} /> {pending ? "Creating…" : "Create token"}
        </button>
      </form>
      {state?.token && (
        <div role="status" className="mt-4 space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          <p className="font-semibold">Token “{state.name}” created. It won’t be shown again.</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[12.5px]">{state.token}</code>
            <CopyButton text={state.token} />
          </div>
          <p>Add CourseForge to Claude Code:</p>
          <div className="flex items-start gap-2">
            <code className="min-w-0 flex-1 break-all rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[12px]">{cmd}</code>
            <CopyButton text={cmd} />
          </div>
          <p>Or add it to Codex (the token goes in an environment variable, for example in your shell profile):</p>
          <div className="flex items-start gap-2">
            <pre aria-label="Codex setup" className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[12px]">{codex}</pre>
            <CopyButton text={codex} />
          </div>
        </div>
      )}
    </div>
  );
}

export { CopyButton };
