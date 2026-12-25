---
title: Troubleshooting and FAQ
summary: Answers to the questions people ask most, from sign-in trouble to LMS quirks.
section: Running Carmia
order: 2
---

## Signing in

**I forgot my password.** Ask an owner to reset it (**Admin → Members → ⋯ → Reset password**). You'll get a one-time password and choose a new one when you sign in.

**It says "Too many attempts".** Sign-in for that email is locked for 15 minutes after repeated wrong passwords. Wait, or ask an owner to reset your password.

**I lost my phone and can't enter a code.** Use one of your recovery codes, or ask an owner to [reset your two-factor sign-in](/help/two-factor#lost-your-phone-or-passkey).

**My code is always wrong.** Check that your phone sets its time automatically: codes depend on it. Each code works once, so wait for the next one if you've just used it.

**It says the account is suspended.** An owner suspended it. Ask them to reactivate it.

**There's no password box, only "Sign in with JumpCloud" (or SSO).** Your organization signs people in with single sign-on, and may allow passwords for owners only. Use the SSO button. Owners can still use a password: select **Sign in with a password** under the button.

**I keep getting signed out.** Your organization may sign people out after a period of inactivity, or after a number of days. Changing your password also signs out your other browsers.

## Editing

**My changes didn't save.** The header shows **Saved** when changes are stored. If it shows that it's reconnecting, check your network and keep the tab open: your edits sync when the connection is back.

**I can't edit a course.** Viewers can't edit. If a brand kit is locked, its colors, fonts or shape can't be changed in courses that use it.

**Someone else's changes appear while I type.** That's live co-editing. Undo only undoes your own steps in your session. To take back what an AI assistant did, use **Undo AI change** beside it.

**A Storyline block doesn't complete the course.** Tracking by a Storyline block needs a Storyline **LMS** publish (SCORM 1.2 or 2004) with a completion trigger; a web publish never reports. Upload the LMS publish again if it was uploaded before December 2026. See [Storyline content](/help/media#storyline-content).

**An image is cropped.** Image blocks show the whole picture when their **Shape** is *Original* (the default). With a fixed shape (16:9, 4:3, 1:1, 21:9), or in a banner or background, set the focal point to choose what stays in view: click the image preview in the block settings.

**I deleted a course by mistake.** Its owner can restore it from the **Deleted** tab on the Courses page for 30 days.

**I want an earlier version back.** Open **Snapshots** from the editor's **⋯ More** menu and restore one. The current version is saved first, so you can change your mind. See [Version history](/help/editor-basics#version-history-snapshots).

## Sharing

**A reviewer can't open the link.** It may have expired or been turned off, or your organization turned review links off. Create a new one with **Share for review**.

**Reviewers don't see my latest edits.** Review links show a published version. Use **Publish latest changes** in **Share for review** to give them a new version.

## LMS

See [Export to your LMS → Troubleshooting](/help/lms-packages#troubleshooting).

## AI assistants

**My assistant says it can't connect.** Check that AI access is on (**Admin → Settings**), that your connection wasn't revoked (**AI connections**), and that your account is active.

**JumpCloud says "This tool isn't allowed".** You're connecting through your company's AI gateway, and your AI client isn't turned on there. An admin turns it on in JumpCloud under **Access → AI Gateway → Authorized Clients** (see [Setting up JumpCloud](/help/jumpcloud)).

**The assistant can't change anything.** Viewers' assistants are read-only, and locked brand kits can't be changed by anyone but owners.

## Self-hosting

**The installer says Docker isn't installed or can't be reached.** Install Docker with the Compose plugin, then run the installer as root (`sudo bash`) or as a user in the `docker` group.

**HTTPS doesn't work with `--domain`.** The domain's DNS must point at the machine, and ports 80 and 443 must reach it from the internet: Let's Encrypt checks both. See `docker compose logs edge` in `/opt/courseforge`.

**Signing in doesn't stick.** `PUBLIC_URL` in `/opt/courseforge/.env` must be the address in your browser's bar, including `https://` or `http://`. Sessions are marked secure on https addresses, so an https `PUBLIC_URL` opened over plain http won't keep you signed in.

**Live editing or "connecting…" never finishes.** `COLLAB_PUBLIC_URL` must match `PUBLIC_URL` (`wss://` for https, `ws://` for http, ending in `/collab`), and any proxy in front must pass websockets through.

**Everyone seems to come from the same address.** If the audit log shows one private address (such as `172.18.0.1`) for every visitor, Docker is hiding the real ones, and sign-in limits meant for one network then count everybody together. Three setups do this:

- **IPv6 visitors, but containers that only have IPv4.** Docker passes these connections on itself, under its own address. [Turn on IPv6 for Docker's networks](https://docs.docker.com/engine/daemon/ipv6/), or publish Carmia on IPv4 only.
- **Rootless Docker.** Depending on its version and settings, its port forwarding can hide addresses. Docker's [rootless troubleshooting](https://docs.docker.com/engine/security/rootless/troubleshoot/) page says how to pass them on (source IP propagation).
- **A proxy in front that doesn't send `X-Forwarded-For`.** Turn it on there. If the proxy has a public address, add that address to `TRUSTED_PROXIES` too, keeping `private` in the list.

**Something's wrong after an upgrade.** `cd /opt/courseforge && docker compose ps` shows what's running, and `docker compose logs studio` (or `collab`, `migrate`) shows why. To go back, set `CF_VERSION` to the previous release in `.env` and run `docker compose up -d`.

