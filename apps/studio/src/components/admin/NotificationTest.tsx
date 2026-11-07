"use client";

import { Loader2, Send } from "lucide-react";
import { useState } from "react";
import { testNotificationAction } from "@/app/admin/actions";

/** "Send a test" for email or Slack (uses the saved settings). */
export function NotificationTest({ channel, label }: { channel: "email" | "slack"; label: string }) {
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="btn-ghost h-9 border border-line bg-white px-3 text-[13px]"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setR(await testNotificationAction(channel));
          setBusy(false);
        }}
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} {label}
      </button>
      <p role="status" className={`text-[12.5px] ${r?.ok ? "text-emerald-800" : "text-red-700"}`}>
        {r?.message}
      </p>
    </div>
  );
}
