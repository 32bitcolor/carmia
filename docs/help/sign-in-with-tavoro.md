---
title: Sign in with Tavoro
summary: Connect CourseForge to Tavoro so your team signs in with one account, and people removed in Tavoro lose access here.
section: Administration
order: 52
---

[Tavoro](https://github.com/32bitcolor/tavoro) is the workbench where instructional-design teams run intake, projects, storyboards and reviews. Connected to it, CourseForge signs people in with their Tavoro account (including their company single sign-on, if Tavoro uses it), and Tavoro's sidebar opens CourseForge already signed in.

## Connect

1. In Tavoro, as a workspace admin, open **Settings → Connected apps**, enter this CourseForge's address and click **Connect**.
2. Copy the connection key Tavoro shows (it starts with `tavoro-connect:`; it's shown only once).
3. Here, as an owner, open **Admin → Settings → Sign in with Tavoro**, paste the key and click **Save**. CourseForge checks the key with Tavoro first.

The sign-in page now has **Sign in with Tavoro**, and the sidebar has a **Tavoro** link back.

## Who can sign in

Members of the connected Tavoro workspace. The first time someone signs in:

- if a CourseForge account has the same email, it's linked to their Tavoro account;
- otherwise a new account is made with the **Role for new accounts** (Editor or Viewer), unless **Create accounts for new Tavoro members** is off.

Roles here stay CourseForge's: change them in **Admin → Members**. Names follow Tavoro.

## Only sign in with Tavoro

With **Only sign in with Tavoro** on, the sign-in page goes straight to Tavoro, and members can't use a password. Owners still can, at `/login?password=1`, so you can get in if Tavoro is unavailable.

## Suspensions follow Tavoro

Every five minutes CourseForge reads Tavoro's member list. Anyone suspended or removed there is suspended here and signed out; reactivate them in Tavoro and they're reactivated here. Owners are never suspended this way. **Last member sync** under the setting shows when this last worked, and any problem (for example, if the app was disconnected in Tavoro).

## Disconnect

Type `-` in the key field and save, or disconnect in Tavoro. Accounts and their work stay; members who only ever signed in with Tavoro need an owner to [reset their password](/help/admin-members) to sign in again.
