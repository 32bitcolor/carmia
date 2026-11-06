"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-render the page's server data every few seconds (a run in progress). */
export function AutoRefresh({ every }: { every: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), every);
    return () => clearInterval(t);
  }, [every, router]);
  return null;
}
