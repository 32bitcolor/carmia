"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/app/actions";

export function AuthCard({ title, subtitle, action, submit, children, before, after, hideForm }: { title: string; subtitle: string; action: (s: FormState, f: FormData) => Promise<FormState>; submit: string; children: ReactNode; before?: ReactNode; after?: ReactNode; hideForm?: boolean }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2.5">
          <Logo />
          <span className="text-[15px] font-bold tracking-tight">Carmia</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1.5 text-sm text-ink-3">{subtitle}</p>
        {before && <div className="mt-7">{before}</div>}
        {!hideForm && (
        <form action={formAction} className={`${before ? "" : "mt-7 "}space-y-4`}>
          {children}
          {state?.error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {state.error}
            </p>
          )}
          <button className="btn-primary w-full" disabled={pending}>
            {pending ? "Please wait…" : submit}
          </button>
        </form>
        )}
        {after}
      </div>
    </main>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  // Carmia icon: the detailed faceted songbird on a cream tile (docs/brand/carmia-favicon.svg = app/icon.svg).
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" aria-hidden>
      <path d="M256.00 128.00 L255.98 157.05 L255.94 166.33 L255.86 173.07 L255.75 178.55 L255.61 183.25 L255.44 187.40 L255.24 191.15 L255.01 194.57 L254.75 197.74 L254.45 200.68 L254.12 203.44 L253.77 206.04 L253.38 208.50 L252.95 210.83 L252.50 213.05 L252.01 215.17 L251.49 217.19 L250.93 219.12 L250.35 220.97 L249.73 222.75 L249.07 224.45 L248.38 226.09 L247.65 227.67 L246.89 229.18 L246.09 230.64 L245.26 232.04 L244.38 233.40 L243.47 234.70 L242.52 235.95 L241.53 237.15 L240.50 238.31 L239.43 239.43 L238.31 240.50 L237.15 241.53 L235.95 242.52 L234.70 243.47 L233.40 244.38 L232.04 245.26 L230.64 246.09 L229.18 246.89 L227.67 247.65 L226.09 248.38 L224.45 249.07 L222.75 249.73 L220.97 250.35 L219.12 250.93 L217.19 251.49 L215.17 252.01 L213.05 252.50 L210.83 252.95 L208.50 253.38 L206.04 253.77 L203.44 254.12 L200.68 254.45 L197.74 254.75 L194.57 255.01 L191.15 255.24 L187.40 255.44 L183.25 255.61 L178.55 255.75 L173.07 255.86 L166.33 255.94 L157.05 255.98 L128.00 256.00 L98.95 255.98 L89.67 255.94 L82.93 255.86 L77.45 255.75 L72.75 255.61 L68.60 255.44 L64.85 255.24 L61.43 255.01 L58.26 254.75 L55.32 254.45 L52.56 254.12 L49.96 253.77 L47.50 253.38 L45.17 252.95 L42.95 252.50 L40.83 252.01 L38.81 251.49 L36.88 250.93 L35.03 250.35 L33.25 249.73 L31.55 249.07 L29.91 248.38 L28.33 247.65 L26.82 246.89 L25.36 246.09 L23.96 245.26 L22.60 244.38 L21.30 243.47 L20.05 242.52 L18.85 241.53 L17.69 240.50 L16.57 239.43 L15.50 238.31 L14.47 237.15 L13.48 235.95 L12.53 234.70 L11.62 233.40 L10.74 232.04 L9.91 230.64 L9.11 229.18 L8.35 227.67 L7.62 226.09 L6.93 224.45 L6.27 222.75 L5.65 220.97 L5.07 219.12 L4.51 217.19 L3.99 215.17 L3.50 213.05 L3.05 210.83 L2.62 208.50 L2.23 206.04 L1.88 203.44 L1.55 200.68 L1.25 197.74 L0.99 194.57 L0.76 191.15 L0.56 187.40 L0.39 183.25 L0.25 178.55 L0.14 173.07 L0.06 166.33 L0.02 157.05 L0.00 128.00 L0.02 98.95 L0.06 89.67 L0.14 82.93 L0.25 77.45 L0.39 72.75 L0.56 68.60 L0.76 64.85 L0.99 61.43 L1.25 58.26 L1.55 55.32 L1.88 52.56 L2.23 49.96 L2.62 47.50 L3.05 45.17 L3.50 42.95 L3.99 40.83 L4.51 38.81 L5.07 36.88 L5.65 35.03 L6.27 33.25 L6.93 31.55 L7.62 29.91 L8.35 28.33 L9.11 26.82 L9.91 25.36 L10.74 23.96 L11.62 22.60 L12.53 21.30 L13.48 20.05 L14.47 18.85 L15.50 17.69 L16.57 16.57 L17.69 15.50 L18.85 14.47 L20.05 13.48 L21.30 12.53 L22.60 11.62 L23.96 10.74 L25.36 9.91 L26.82 9.11 L28.33 8.35 L29.91 7.62 L31.55 6.93 L33.25 6.27 L35.03 5.65 L36.88 5.07 L38.81 4.51 L40.83 3.99 L42.95 3.50 L45.17 3.05 L47.50 2.62 L49.96 2.23 L52.56 1.88 L55.32 1.55 L58.26 1.25 L61.43 0.99 L64.85 0.76 L68.60 0.56 L72.75 0.39 L77.45 0.25 L82.93 0.14 L89.67 0.06 L98.95 0.02 L128.00 0.00 L157.05 0.02 L166.33 0.06 L173.07 0.14 L178.55 0.25 L183.25 0.39 L187.40 0.56 L191.15 0.76 L194.57 0.99 L197.74 1.25 L200.68 1.55 L203.44 1.88 L206.04 2.23 L208.50 2.62 L210.83 3.05 L213.05 3.50 L215.17 3.99 L217.19 4.51 L219.12 5.07 L220.97 5.65 L222.75 6.27 L224.45 6.93 L226.09 7.62 L227.67 8.35 L229.18 9.11 L230.64 9.91 L232.04 10.74 L233.40 11.62 L234.70 12.53 L235.95 13.48 L237.15 14.47 L238.31 15.50 L239.43 16.57 L240.50 17.69 L241.53 18.85 L242.52 20.05 L243.47 21.30 L244.38 22.60 L245.26 23.96 L246.09 25.36 L246.89 26.82 L247.65 28.33 L248.38 29.91 L249.07 31.55 L249.73 33.25 L250.35 35.03 L250.93 36.88 L251.49 38.81 L252.01 40.83 L252.50 42.95 L252.95 45.17 L253.38 47.50 L253.77 49.96 L254.12 52.56 L254.45 55.32 L254.75 58.26 L255.01 61.43 L255.24 64.85 L255.44 68.60 L255.61 72.75 L255.75 77.45 L255.86 82.93 L255.94 89.67 L255.98 98.95 Z" fill="#F4F1EA"/><g transform="translate(4 10) scale(1.0)"><g transform="translate(-12 -3)"><polygon points="36,206 78,158 112,172" fill="#0B413F" stroke="#0B413F" strokeWidth="1" strokeLinejoin="round"/><polygon points="36,206 112,172 144,206" fill="#0B4D4A" stroke="#0B4D4A" strokeWidth="1" strokeLinejoin="round"/><polygon points="78,158 118,100 112,172" fill="#105E59" stroke="#105E59" strokeWidth="1" strokeLinejoin="round"/><polygon points="118,100 148,128 112,172" fill="#1C7D75" stroke="#1C7D75" strokeWidth="1" strokeLinejoin="round"/><polygon points="112,172 148,128 144,206" fill="#289287" stroke="#289287" strokeWidth="1" strokeLinejoin="round"/><polygon points="118,100 176,56 148,128" fill="#0C514E" stroke="#0C514E" strokeWidth="1" strokeLinejoin="round"/><polygon points="176,56 206,66 214,90" fill="#17716A" stroke="#17716A" strokeWidth="1" strokeLinejoin="round"/><polygon points="176,56 214,90 176,142" fill="#0B4442" stroke="#0B4442" strokeWidth="1" strokeLinejoin="round"/><polygon points="176,56 176,142 148,128" fill="#258D82" stroke="#258D82" strokeWidth="1" strokeLinejoin="round"/><polygon points="214,90 204,128 176,142" fill="#2E9C90" stroke="#2E9C90" strokeWidth="1" strokeLinejoin="round"/><polygon points="148,128 176,142 144,206" fill="#FF9376" stroke="#FF9376" strokeWidth="1" strokeLinejoin="round"/><polygon points="176,142 192,206 144,206" fill="#FC7756" stroke="#FC7756" strokeWidth="1" strokeLinejoin="round"/><polygon points="176,142 204,128 192,206" fill="#E65F40" stroke="#E65F40" strokeWidth="1" strokeLinejoin="round"/><path d="M216 84 L244 96 L212 106 Z" fill="#FF7A59"/><circle cx="190" cy="88" r="6.5" fill="#FFFFFF"/></g></g>
    </svg>
  );
}
