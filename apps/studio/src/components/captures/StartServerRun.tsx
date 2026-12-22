"use client";

import { useActionState } from "react";
import { Loader2, Server } from "lucide-react";
import { startServerRunAction } from "@/app/captures/actions";

export function StartServerRun({ collectionId, screens, running }: { collectionId: string; screens: number; running: boolean }) {
  const [state, action, pending] = useActionState(startServerRunAction, undefined);
  return (
    <form action={action} className="space-y-1.5">
      <input type="hidden" name="id" value={collectionId} />
      <button className="btn-ghost h-9 border border-line" disabled={pending || !screens}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Server className="size-4" aria-hidden="true" />}
        {running ? "See the recapture in progress" : `Recapture all ${screens} from server`}
      </button>
      {state?.error && (
        <p role="alert" className="max-w-xs text-[13px] text-red-700">
          {state.error}
        </p>
      )}
    </form>
  );
}
