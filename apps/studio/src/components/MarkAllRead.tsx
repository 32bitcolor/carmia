"use client";

import { CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { markNotificationsReadAction } from "@/app/notification-actions";

export function MarkAllRead() {
  const router = useRouter();
  return (
    <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]" onClick={async () => (await markNotificationsReadAction(), router.refresh())}>
      <CheckCheck size={15} aria-hidden /> Mark all as read
    </button>
  );
}
