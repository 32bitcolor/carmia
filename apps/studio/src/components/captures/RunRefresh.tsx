"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Keeps a run's page current while it's going (and the tab is being looked at). */
export function RunRefresh() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 3000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
