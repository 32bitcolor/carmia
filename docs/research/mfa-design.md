# Two-factor sign-in (2.4.0): design

**Status:** agreed 2026-12-22. Built, reviewed and documented (docs/help/two-factor.md); the website changes go out with 2.4.0.

People who sign in with a password can add a second step: a code from an authenticator app, or a passkey or
security key. It's optional for each person, and an owner can require it. Single sign-on is unchanged: the
identity provider does its own two-factor.

## What sign-in does today

- `loginAction` (`app/actions.ts`) checks the password, then `startSession` creates the `Session` row and the
  `cf_session` cookie. Single sign-on calls the same `startSession` with `ssoOrgId`. First-run setup calls it too.
- Password reset, by email or by an owner, never signs anyone in. It ends every session.
- `currentUser()` is behind every page, server action and API route. `lib/tokens.ts` does the same for AI tokens.
- "Must choose a new password" is enforced only in `requireUser()`, so API routes don't see it. A two-factor
  requirement can't be built that way: it has to hold in `currentUser()` and in `lib/tokens.ts`.
- Lockout counts are in memory, so a restart clears them. That's fine for passwords, not for six-digit codes.

## Signing in

1. Email and password, as now. If the person has no second step, nothing changes.
2. Otherwise no session starts. A `SignInChallenge` row is made (10 minutes, single use) and a separate `cf_mfa`
   cookie (HttpOnly, signed) points at it. That cookie opens nothing but `/login/verify`.
3. `/login/verify` offers what the person has set up: passkey, authenticator code, or recovery code. The code field
   takes paste and autofill (`autocomplete="one-time-code"`), which WCAG 3.3.8 needs too.
4. A right answer uses up the challenge, then `startSession` runs with `mfaAt` set, and the original address opens.

Rules that are easy to get wrong:

- `throttle.succeed(email)` moves to after the second step. Otherwise someone with the password could clear the count
  as often as they like.
- Wrong codes are counted in the database: 5 per challenge, 10 per person in 15 minutes. Neither limit locks out
  someone else's password sign-in.
- "Password right, second step failed" is audited every time. After the fifth wrong code the person is emailed: someone
  knows their password. (Not at the first, which is nearly always a typo.)
- Each try is written down before the code is checked, so many requests at once can't slip past a limit.
- A new password, a reset, or signing someone out also ends sign-ins still waiting for their code.
- `startSession` itself refuses an account with two-factor unless the second step was passed.
- Suspended accounts and SSO-only organizations get today's messages, before the second step is offered.

## The second steps

**Authenticator app.** RFC 6238: SHA-1, 6 digits, 30 seconds, one step of clock drift either way. The last step used is
stored and moved forward in one conditional update, so a code works once even if sent twice at the same moment.
The secret is sealed with AES-256-GCM like saved sign-ins, under its own HKDF label. Set-up shows a QR code, the key as
text, and on phones a link that opens the authenticator (nobody can scan their own screen). It's saved only after a
right code.

**Passkeys and security keys.** `@simplewebauthn/server` and `/browser` (MIT). Several per person, each with a name.
Only the public key is stored. Origin and relying party come from `PUBLIC_URL`. Browsers allow this only over HTTPS (or
localhost) and on a name, not an IP address, so elsewhere the option explains itself and the authenticator app is offered.
In 2.4.0 a passkey is the second step only. Signing in with a passkey and no password can come later.

**Recovery codes.** Ten, 80 random bits each, stored hashed, each works once. Shown when the first second step is added,
with copy, download and print, and a "I've saved these" check. Making new ones retires the old. They don't depend on
`SESSION_SECRET` or on the server's address, so they still work after either changes.

**Not included:** text messages (SIM swaps, and a paid outside service) and codes by email (whoever has the mailbox can
already reset the password). No "trust this browser": sessions already last as long as the owner allows.

## Managing it: Account → Security

- Add an authenticator app or a passkey, rename or remove one, make new recovery codes, turn it all off.
- Every change needs the current password, and the second step if one is set up.
- Turning it on signs out the person's other browsers, as a password change does.
- Every change is audited and emailed to the person, when the server can send email.

## Requiring it

`OrgSettings.mfaRequired`: `off` (default), `owners`, `everyone`. The setting covers password sign-ins only.

- An owner must have a second step before turning it on, so they can't lock themselves out.
- Someone who hasn't set one up can sign in, but reaches only the set-up page until they do. `currentUser()` returns
  null for them everywhere else (API routes answer 401), and a separate `sessionUser()` serves the set-up page
  (`/two-factor`).
- People already signed in meet the same page at their next click.
- It's asked of the organization someone is working in, at every request, so switching to one that requires it asks
  then: the session needs `mfaAt` or that organization's own single sign-on.
- AI and Carmia Capture tokens of someone who hasn't set it up stop working until they do, with a message saying why.
  They aren't deleted. People who have used the organization's
  single sign-on are left alone: their provider does it. New tokens and OAuth approvals need a full session, so they're covered.
- Turning it off yourself is refused while an organization requires it.
- Before saving, the setting shows how many people it affects. **Admin → Members** gets a two-factor column and filter.

## Getting back in

1. A recovery code.
2. An owner chooses **Reset two-factor** for the member (a separate action from resetting the password). It signs them
   out, is audited and emailed. As with password resets, it's refused for accounts that also belong to another organization.
3. The only owner is locked out: `sudo carmia reset-two-factor EMAIL` on the server. Whoever can run it already
   controls the server. It's audited as done from the server.

A password reset never removes the second step.

## Data

- `TotpFactor`: userId (unique), secret (sealed), lastStep, confirmedAt, and a pending secret while changing apps.
- `CodeAttempt`: userId, at (the per-person limit).
- `Passkey`: userId, credentialId (unique), publicKey, counter, transports, name, createdAt, lastUsedAt.
- `PasskeyChallenge`: what a browser was asked to sign. One use, one person, one purpose, ten minutes.
- `RecoveryCode`: userId, codeHash (unique), usedAt.
- `SignInChallenge`: userId, purpose, webauthnChallenge, next, attempts, expiresAt, usedAt.
- `Session.mfaAt`, `OrgSettings.mfaRequired`. All additive, so the migration is safe to roll back past.
- The account's data export lists factors by name and date, never secrets.

Changing `SESSION_SECRET` makes authenticator secrets unreadable. That fails closed: recovery codes and passkeys still
work, and the message says so. `carmia restore` already brings the old secret back.

## Order of work

1. **Core:** schema, codes, recovery codes, the challenge, `/login/verify`, Account → Security, audit and email.
2. **Passkeys.**
3. **Requiring it:** the setting, `currentUser()` and tokens, the members column, owner reset, the CLI.
4. **Finish:** help article, security overview, website Enterprise section, full security review of the change.

Each step ships to test on its own. Nobody sees a change until they add a second step.

## Tests

- **Unit:** RFC 6238 vectors, drift, replay, two requests with one code, recovery codes used once, attempt limits,
  expired and reused challenges, a sealed secret with the wrong key.
- **A sweep over every API route** that no pending or not-enrolled session, and no blocked token, gets anything but 401,
  so a route added later is covered.
- **End to end:** authenticator and recovery codes in Chromium, Firefox and WebKit, on a phone size too; passkeys with
  Chromium's virtual authenticator; requiring it; owner reset; switching organization; SSO left alone; axe and
  keyboard on each new page.
- **By hand before release:** a real passkey on an iPhone and a Mac, a security key if there's one, and an
  authenticator app on a phone.

## Decided (2026-12-22)

1. **Methods:** authenticator app codes and passkeys, both in 2.4.0. Passkeys resist phishing, codes don't.
2. **When required, AI and Capture tokens** of people who haven't set it up are paused. Otherwise a token is a way
   round the rule.
3. **Timing:** a requirement applies at the next click, with no grace period.

## Known limits

- Someone who has only the password of a person **without** two-factor, in an organization that requires it, can set it up
  before they do. Every such scheme has this moment; the person is emailed, and an owner can reset it.
- A course open for co-editing when a requirement starts stays connected until its token runs out (10 minutes at most
  before the next one is refused).
- Changing the account's email asks for the password, not the second step. The old address isn't told.
