---
title: Organizations
summary: Organizations are kept separate, each with its own members, courses and settings. If you belong to more than one, switch between them from the menu under your name.
section: Accounts and administration
order: 5
---

On web.carmia.io, every organization is **kept separate**. Each one has its own members, courses, folders, brand kits, font library, image library, bulk imports, review and share links, LMS connections, single sign-on, AI access, audit log and settings. People in one organization can't see or reach anything in another, and links (review, share, live session) only ever open what they were made for.

Every organization lives at the same address: there's no separate web address per organization. On web.carmia.io you sign in at web.carmia.io, whichever organization you work in.

A self-hosted Carmia is one organization. To keep separate teams or clients apart on your own servers, run a separate Carmia for each.

## Being in more than one organization

One account (one email and password) can belong to several organizations, with a different role in each: an owner in your own, a viewer in a client's.

- **Switch** from the menu under your name, bottom left. The list shows every organization you're in; the one you're working in is checked. Choosing another takes you to its home page.
- **Links switch for you.** Open a link to a course in another of your organizations (from an email, say) and Carmia switches to that organization and opens it.
- When someone adds you to their organization with your existing email, you **keep your password**: you'll just find the new organization in the menu.
- Your name, email and password belong to your account, not to an organization. If you're in more than one, an organization's owners can't change them, reset your password or sign you out everywhere. Each organization can still change your role, suspend you there or remove you, which leaves your other organizations as they were.

## Single sign-on

Each organization connects its own identity provider in **Admin → Single sign-on**, and gets a **sign-in name** there (for example `acme-learning`). On a Carmia with several organizations, the sign-in page asks for that name before sending people to their provider. The provider's **Login URL** (for the app's tile in its user portal) already includes it: `/auth/sso/start?org=acme-learning`. Changing the sign-in name changes that URL, so update your provider's app too.

Someone signed in through an organization's single sign-on works in that organization only. If an organization allows passwords for owners only, members can't use a password to open it.

## When an organization is paused

If an organization's access is paused, its members can't open it until it's back: if you're in other organizations you land in one of those, otherwise you're signed out. Its links (review, share, live sessions), AI connections, LMS launches and scheduled work stop too. Nothing is deleted, and everything comes back as it was.
