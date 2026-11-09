"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/app/actions";

export function AuthCard({ title, subtitle, action, submit, children, before, hideForm }: { title: string; subtitle: string; action: (s: FormState, f: FormData) => Promise<FormState>; submit: string; children: ReactNode; before?: ReactNode; hideForm?: boolean }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2.5">
          <Logo />
          <span className="text-[15px] font-bold tracking-tight">CourseForge</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1.5 text-sm text-ink-3">{subtitle}</p>
        {before}
        {!hideForm && <form action={formAction} className="mt-7 space-y-4">
          {children}
          {state?.error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {state.error}
            </p>
          )}
          <button className="btn-primary w-full" disabled={pending}>
            {pending ? "Please wait…" : submit}
          </button>
        </form>}
      </div>
    </main>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#16181d" />
      <path d="M9 21.5 16 9l7 12.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12.2 16.5h7.6" stroke="#3d5afe" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
