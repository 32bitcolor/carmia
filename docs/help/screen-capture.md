---
title: Screenshots of your apps
summary: Capture screenshots of a web app (such as a demo tenant's admin portal) into the image library, with highlights and blurring, and capture them again when the app changes.
section: Building courses
order: 15.5
---

CourseForge can sign in to a web app in a headless browser, go to a page, and take a screenshot for your courses: for example, a demo tenant's admin portal for a product walkthrough. Each screenshot keeps its **recipe** (where to go and what to do), so you can capture it again when the app changes, and every capture is kept as a version.

## Set up an app (organisation owners)

Open **Admin → Screen capture** and select **Add a capture profile**:

- **Name** and **Start address**: the app's address, such as `https://console.example.com/`.
- **Allowed domains**: captures only open pages on these domains (`*.example.com` allows every subdomain). Include the sign-in page's domain if it's different.
- **Sign-in**:
  - **Automatic** fills the email (or username), password and one-time code fields as the app asks for them, including two-step sign-ins.
  - **Custom steps** follow your own list.
  - **No sign-in** is for public pages.

  Enter the username, password and, if the account uses an authenticator app, the **authenticator secret** (the text key shown when MFA is set up). CourseForge then makes the codes itself.

Sign-in details are encrypted and never shown again, to people or to AI assistants. CourseForge keeps the signed-in session, so it only signs in again when the session expires (**Forget session** makes it sign in next time).

Use a **demo environment**, not production: captures sign in and click through the app.

## Pop-ups, banners and other temporary messaging

Apps show things that don't belong in training images: a free-trial banner, a "what's new" guide, a cookie notice, a toast that just popped up. With **Remove temporary messaging** on (each app's profile in **Admin → Screen capture**; on by default), CourseForge clears them before every screenshot:

- Everything is **hidden, never clicked**, so cleanup can't change anything in the app (no "Got it" or "unsaved changes" side effects).
- Pop-ups that appear when a page opens are hidden, with the dimming behind them. Dialogs that a screenshot's **steps** open on purpose stay.
- In-app guides and chat (Pendo, Appcues, Intercom, WalkMe and similar), cookie notices and small floating toasts are hidden.
- Banners, cards and pop-ups mentioning a free trial, a fair-use period or upgrading are hidden (even when the words are split across links), along with any words you add under **Also hide banners and pop-ups mentioning** (such as "scheduled maintenance").
- Full-width alert strips pinned to the top of the page (account alerts, announcements) are hidden.
- Anything else: list its CSS selector under **Always hide these elements** (every screenshot of the app), or under **Hide** in one screenshot's settings.

Hidden things take their space with them, so the page looks as it normally does. Each new screenshot lists what was removed (and so does a refresh run's report), so you can check nothing important went. Anything still floating over the page is listed under **Still on the page** with a **Hide** button: it adds that element to the screenshot's Hide list, and **Capture** again updates the same screenshot. To clean up screenshots taken before, refresh them: the cleaner pages count as changes, so courses using them are updated for review.

## Take a screenshot

Open **Images** in the sidebar and select **New screenshot**:

1. Choose the **App**, a **Name**, and the **Page** (a path like `/#/devices` or a full address on the allowed domains).
2. Add **Steps** if the page needs actions first: click a menu, fill a search box, or wait for something to appear. Targets are CSS selectors (`#add`, `.toolbar button`) or text, like `text=Add device`.
3. Choose the **Window** size and **Sharpness** (2x is crisp on high-resolution screens), and optionally **Crop to** one element.
4. **Highlights** draw a box around an element. Turn on **Numbered** to number the steps in a sequence.
5. **Blur** hides personal data such as names and emails.
6. **Ignore when comparing versions** marks parts that always change (dates, counters).
7. Add **Alt text** and select **Capture**.

The screenshot is saved to the image library. Copy its address from its details to use in a block, or ask your AI assistant to place it.

## Capture every page (organisation owners)

To screenshot a whole app at once, select **Images → Capture every page**, choose the app, and either:

- **Find pages first**: CourseForge signs in, follows the app's links and lists the pages it found. Untick any you don't want, then **Capture**.
- **Find and capture all**: finds and captures in one go, in the background. Use this for big apps; finding pages can take a few minutes.

Each page gets its own screenshot (named from the page's heading) with a recipe, so refresh runs keep it current like any other. Pages that already have a screenshot are captured again too: any that changed get a new version, and courses using them are updated for review (like **Refresh screenshots**). Untick **Also refresh pages that already have a screenshot** to only add new pages. The run's report shows how many pages were found, captured, already captured or failed.

The crawl is careful with the app:

- It follows **links**, and opens the app's **navigation menus** (sidebar sections that pop out or expand, even when their items aren't links) by clicking items in the navigation only, never in page content. Pages found through a menu are named after their menu item and labelled with the section ("Device Management").
- It stays on the app's allowed domains.
- It never opens **sign-out** or data-changing links or menu items (anything like sign out, delete, remove, reset, deactivate, revoke, restart or run now), and stops if it ever finds itself signed out.
- Pages with **ids** (one user, one device…) are captured once, as an example.
- **At most** limits the number of pages (default 150), and **Clicks deep** how far from the start page it goes (default 3). **Skip pages matching** leaves out sections, such as `*/reports/*`.

A crawl captures pages as they first appear. Dialogs, tabs, drawers and other states behind a click still need a screenshot with steps (**New screenshot**).

AI assistants can do the same: `discover_pages` lists an app's pages, and `capture_all_pages` captures every page (or the ones you choose). For example: *"Capture every page of the demo admin portal, except Reports."*

## Keep them current

**Recapture** takes one screenshot again with the same recipe; **Edit** changes the recipe first. Each capture is a new version, and the details show every version and the courses that use the image. Courses keep the version they have until a refresh run updates them.

## Refresh runs (organisation owners)

**Images → Refresh screenshots** captures every screenshot again:

1. Each new capture is compared with the current version, outside the areas marked **Ignore when comparing versions**. Pages that haven't changed compare as identical, so even a renamed button counts as a change.
2. A changed screenshot becomes a new version.
3. Every course that uses an older version of it is updated to the new one, and the change is recorded for the course's owner to review.

The run's **report** (also under **Images → Run history**) shows each screenshot (changed, with how much and before and after; unchanged; or failed, with why in plain words and the technical details underneath) and the courses updated, with their review status. Runs continue in the background, and the report updates as they go.

### Scheduled runs

To keep screenshots current without anyone remembering to refresh them, give the app a schedule in **Admin → Screen capture**: under **Scheduled refresh**, choose **Every day** or **Every week** (and the day) and the hour. Times are in the organisation's time zone, set in **Admin → Settings → Organisation**. The profile shows when the next run is.

A scheduled run refreshes every screenshot of that app, exactly like **Refresh screenshots**, and its report says it was started **on schedule**. Changed screenshots update courses and ask their owners to review, as below. If some screenshots fail (for example, the demo account's password changed), organisation owners get a **Screenshot refresh problems** notification with the reason.

AI assistants can start a run (`refresh_screenshots`, for one app or chosen screenshots) and read its report (`get_refresh_report`).

## Review and sign off

When a run updates a course, its owner and the organisation owners get a **notification** (under **Notifications** in the sidebar, and by email or Slack if your organisation has [set them up](/help/admin-settings#notifications)). The course shows **image updates waiting for review**, and it can't be published until they're reviewed: LMS exports and live package updates are blocked, with a message saying why. The course's JSON stays available.

1. Open the notification, or select **Review images** in the editor.
2. For each update, compare **Before** and **After** (the course already shows the after image), then **Keep** it, or **Revert** it to put the earlier image back.
3. Select **Sign off** when you're done. Anything still waiting is kept, the course can be published again, and the sign-off is recorded in **Admin → Audit log**.
4. Publish as usual: export for your LMS, or update the live package.

Only the course's owner or an organisation owner can review and sign off. AI assistants can list what's waiting (`list_image_reviews`), but signing off is always a person's decision.

## With AI assistants

Assistants can list the apps (`list_capture_profiles`), take screenshots (`capture_screenshot`), see them, capture them again (`recapture_screenshot`), and find images (`list_images`). For example: *"Capture the Devices page of the demo admin portal, highlight Add device, and put it in lesson 2 of the onboarding course."*
