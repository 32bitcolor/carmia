/** Shared install: single sign-on starts from the organization's sign-in name (there are no per-org addresses). */
export function SsoOrgForm({ next }: { next: string }) {
  return (
    <form action="/auth/sso/start" method="get" className="space-y-2">
      <input type="hidden" name="next" value={next} />
      <label className="label" htmlFor="sso-org">
        Organization sign-in name
      </label>
      <div className="flex gap-2">
        <input className="field min-w-0 flex-1" id="sso-org" name="org" autoComplete="organization" autoCapitalize="none" spellCheck={false} placeholder="e.g. acme" aria-describedby="sso-org-help" required pattern="[A-Za-z0-9-]+" />
        <button type="submit" className="btn-primary h-11 shrink-0">
          Sign in with SSO
        </button>
      </div>
      <p id="sso-org-help" className="text-[12.5px] text-ink-3">
        Your organization’s owner can tell you its sign-in name.
      </p>
    </form>
  );
}
