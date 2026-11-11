---
title: Sign in with Tavoro
summary: Connect CourseForge to Tavoro so your team signs in with one account, people removed in Tavoro lose access here, and reviews show up as Tavoro cards.
section: Administration
order: 52
---

[Tavoro](https://github.com/32bitcolor/tavoro) is the workbench where instructional-design teams run intake, projects, storyboards and reviews. Connected to it, CourseForge signs people in with their Tavoro account (including their company single sign-on, if Tavoro uses it), and Tavoro's sidebar opens CourseForge already signed in.

## Connect

1. In Tavoro, as a workspace admin, open **Settings → Connected apps**, enter this CourseForge's address and click **Connect**.
2. Copy the connection key Tavoro shows (it starts with `tavoro-connect:`; it's shown only once).
3. Here, as an owner, open **Admin → Settings → Sign in with Tavoro**, paste the key and click **Save**. CourseForge checks the key with Tavoro first.

The sign-in page now has **Sign in with Tavoro**, and the sidebar has a **Tavoro** link back.

## Courses on Tavoro cards

In Tavoro, a card can be linked to a course here: from the card's **Course** section, people link a course they can edit, or start a new one named after the card. The card shows the course's state (Draft, In review when it has an active review link, Live in LMS when it has an active live package), its lessons, open review comments and any problems the Check panel finds.

When a course is linked, the editor's header shows **Tavoro** and the card's key (like `SAE-3`); click it to open the card. Someone has to sign in here with Tavoro once before Tavoro can list their courses.

## Courses from Tavoro storyboards

**Create course** on a Tavoro storyboard makes a first draft here, owned by whoever clicked it: one lesson per screen, built from the screen's on-screen text, with the project's objectives on the cover. Everything written for the team (narration, visual, interaction and developer notes, and the project's assessment items) arrives as **build notes**: open comments from "Storyboard" on each lesson. Work through them in the comments panel and resolve each one as you build it.

## Who can sign in

Members of the connected Tavoro workspace. The first time someone signs in:

- if a CourseForge account has the same email, it's linked to their Tavoro account;
- otherwise a new account is made, unless **Create accounts for new Tavoro members** is off.

## Roles follow Tavoro

With **Roles follow Tavoro** on (the default), Tavoro workspace admins are **owners** here, and everyone else gets the **Role for Tavoro members who aren't admins** (Editor or Viewer). Roles are updated each time someone signs in and every few minutes, so promoting someone in Tavoro promotes them here too. Their roles are locked in **Admin → Members** (marked **Tavoro**); change them in Tavoro. CourseForge always keeps at least one active owner, so it never demotes or suspends the last one.

With it off, that role is only where new accounts start, and you manage roles here. Names always follow Tavoro.

## Only sign in with Tavoro

With **Only sign in with Tavoro** on, the sign-in page goes straight to Tavoro, and members can't use a password. Owners still can, at `/login?password=1`, so you can get in if Tavoro is unavailable.

## Suspensions follow Tavoro

Every five minutes CourseForge reads Tavoro's member list. Anyone suspended or removed there is suspended here and signed out; reactivate them in Tavoro and they're reactivated here. Owners are never suspended this way. **Last member sync** under the setting shows when this last worked, and any problem (for example, if the app was disconnected in Tavoro).

## Reviews appear in Tavoro

When you [share a course for review](/help/preview-and-review), CourseForge tells Tavoro: a card is made for that review link, on the board of the Tavoro card your course is linked to, and **each reviewer's comment is a subtask** on it. Resolving a comment in CourseForge ticks its subtask, and re-opening it (or a reviewer replying) un-ticks it. It works the other way too: ticking the subtask in Tavoro resolves the comment here. The Share dialog shows the card's key once it exists.

- You get **one card per review link**, not a card per comment. The person who made the link is assigned to it and watches it.
- If the course isn't linked to a Tavoro card yet, no card is made. The review is held, and when you link a card in Tavoro it comes across within a few minutes.
- A reviewer's **replies** show in Tavoro as comments on that comment's subtask, with the reviewer's name.
- Review links you made before connecting Tavoro are sent too, as long as they haven't expired or been turned off, with the comments already on them.
- Deleting the card in Tavoro stops it being made again.
- The review link's address is never sent to Tavoro.

## Disconnect

Type `-` in the key field and save, or disconnect in Tavoro. Accounts and their work stay; members who only ever signed in with Tavoro need an owner to [reset their password](/help/admin-members) to sign in again.
