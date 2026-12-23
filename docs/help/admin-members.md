---
title: Members and roles
summary: Add people, choose roles, reset passwords, sign people out, suspend and remove members.
section: Accounts and administration
order: 3
---

Owners manage members in **Admin → Members**.

![Admin → Members: search, roles, status and last activity, with actions for each member.](/help/admin-members.png "Members")

## Roles

| | Owner | Editor | Viewer |
|---|---|---|---|
| View and preview courses, comment | ✓ | ✓ | ✓ |
| Create, edit, share and export courses | ✓ | ✓ | |
| Create brand kits and templates | ✓ | ✓ | |
| Connect AI assistants | ✓ | ✓ | read-only, if allowed |
| Edit locked brand kits | ✓ | | |
| Administration (members, settings, audit log, AI access) | ✓ | | |

Change a role with the drop-down in the member's row. There must always be at least one active owner.

## Add a member

Enter a name, an email and a role, then **Add**. Carmia shows a **one-time password** once; send it to them privately. They choose their own password the first time they sign in.

If the email already belongs to a Carmia account (someone in another organization on the same Carmia), they **join with that account** instead: no one-time password, and their password doesn't change. They'll find your organization in the menu under their name. See [Organizations](/help/organizations).

Someone who's also in another organization keeps control of their own account: here you can change their role, suspend them or remove them from this organization, but not change their name, email or password, or sign them out everywhere.

## Member actions

Open **⋯** on a member's row:

- **Edit name or email**.
- **Reset password**: they're signed out everywhere and get a new one-time password (shown once).
- **Reset two-factor** (for people who have it): removes their passkeys, authenticator app and recovery codes, for someone who's lost them all. [When to use it](/help/two-factor#reset-it-for-someone).
- **Sign out everywhere**: ends all their browser sessions (they can sign straight back in).
- **Suspend**: they can't sign in, their sessions end and their AI assistants stop working. Their courses stay where they are. **Reactivate** restores access.
- **Remove…**: deletes the account after you type their email. Their courses, uploads, brand kits and templates move to the member you choose (you, by default). Suspend instead if they might come back.

The **Status** column shows *Active*, *Suspended* or *Password change pending*; **Last active** and the number of signed-in browsers help you spot unused accounts.

Every one of these actions is recorded in the [audit log](/help/admin-settings#audit-log).
