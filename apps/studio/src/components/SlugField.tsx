"use client";

import { useEffect, useRef, useState } from "react";
import { checkSlugAction } from "@/app/signup/actions";

const suggest = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "");

/** The organisation name and the address it suggests (editable), checked as you type. */
export function OrgAndSlug({ domain }: { domain: string }) {
  const [org, setOrg] = useState("");
  const [slug, setSlug] = useState("");
  const [edited, setEdited] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const seq = useRef(0);
  const value = edited ? slug : suggest(org);
  useEffect(() => {
    if (!value) return setProblem(null);
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const p = await checkSlugAction(value);
      if (n === seq.current) setProblem(p);
    }, 350);
    return () => clearTimeout(t);
  }, [value]);
  return (
    <>
      <div>
        <label className="label" htmlFor="orgName">
          Organisation
        </label>
        <input className="field" id="orgName" name="orgName" autoComplete="organization" required maxLength={80} value={org} onChange={(e) => setOrg(e.target.value)} autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="slug">
          Your address
        </label>
        <div className="flex items-stretch overflow-hidden rounded-lg border border-line bg-white focus-within:ring-2 focus-within:ring-accent">
          <input
            className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none"
            id="slug"
            name="slug"
            required
            maxLength={30}
            value={value}
            onChange={(e) => (setEdited(true), setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")))}
            aria-describedby="slug-help"
            aria-invalid={problem ? true : undefined}
            autoCapitalize="none"
            spellCheck={false}
          />
          <span className="grid place-items-center border-l border-line bg-canvas px-2.5 text-[13px] text-ink-3">.{domain}</span>
        </div>
        <p id="slug-help" className={`mt-1 text-[12px] ${problem ? "text-red-700" : "text-ink-3"}`} aria-live="polite">
          {problem ?? (value ? `Your CourseForge will be at ${value}.${domain}` : "Lowercase letters, numbers and hyphens.")}
        </p>
      </div>
    </>
  );
}

/** Password and confirmation: the requester's owner account in their new CourseForge. */
export function PasswordPair({ min = 10, hint = "At least 10 characters. You'll sign in to your CourseForge with it." }: { min?: number; hint?: string } = {}) {
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const mismatch = again.length > 0 && again !== pw;
  return (
    <>
      <div>
        <label className="label" htmlFor="password">
          Password
        </label>
        <input className="field" id="password" name="password" type="password" autoComplete="new-password" required minLength={min} maxLength={200} value={pw} onChange={(e) => setPw(e.target.value)} aria-describedby="password-help" />
        <p id="password-help" className="mt-1 text-[12px] text-ink-3">
          {hint}
        </p>
      </div>
      <div>
        <label className="label" htmlFor="confirm">
          Confirm password
        </label>
        <input
          className="field"
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          minLength={min}
          maxLength={200}
          value={again}
          onChange={(e) => {
            setAgain(e.target.value);
            e.target.setCustomValidity(e.target.value && e.target.value !== pw ? "The passwords don't match." : "");
          }}
          aria-invalid={mismatch || undefined}
          aria-describedby={mismatch ? "confirm-help" : undefined}
        />
        {mismatch && (
          <p id="confirm-help" className="mt-1 text-[12px] text-red-700" aria-live="polite">
            The passwords don't match.
          </p>
        )}
      </div>
    </>
  );
}
