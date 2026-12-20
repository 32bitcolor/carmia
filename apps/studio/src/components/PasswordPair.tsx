"use client";

import { useState } from "react";

/** A new password and its confirmation (checked as you type). */
export function PasswordPair({ min = 10, hint = "At least 10 characters." }: { min?: number; hint?: string } = {}) {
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
