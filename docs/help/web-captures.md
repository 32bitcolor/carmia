---
title: Capture your app with Carmia Capture
summary: Capture screens of any web app as real, editable web pages with the Carmia Capture extension for Chrome. Captures wait for the page to finish loading, and you recapture them when the app changes: your edits carry over.
section: Screenshots and images
order: 1
---

**Carmia Capture** is a Chrome extension. It saves the screens of a web app you're using as real web pages, not pictures:

- They stay sharp at any size.
- Every word is text you can find, edit and translate.
- Menus and hover effects still respond to the pointer.

Nothing in a capture runs: scripts are left out and captures never contact the app again. That's why a captured screen keeps working after the app changes.

You capture in your own browser, signed in as you normally are. Carmia never needs the app's passwords or an account of its own.

## Install the extension

1. Open [Carmia Capture in the Chrome Web Store](https://chromewebstore.google.com/detail/carmia-capture/eiabknnkokgegkmfanjjmbjkmbgpkfii) and select **Add to Chrome**.
2. Pin it: select the puzzle icon in Chrome's toolbar, then the pin next to **Carmia Capture**.

Chrome keeps it up to date for you. The extension also works in Microsoft Edge and Brave, which can add extensions from the Chrome Web Store.

**Already installed it from the zip?** Remove that copy in `chrome://extensions` before you add the one from the store, so you don't have two. Then connect it again.

Chrome keeps a copy from the store up to date by itself, usually within a few hours of a new version. To get it now, open Carmia Capture's menu (**☰**) and select **Check for updates**, then **Update now** if there is one.

### Install it without the store

If your organization blocks the Chrome Web Store, your Carmia has a copy too:

1. [Download Carmia Capture](/downloads/carmia-capture.zip) and unzip it.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
3. Select **Load unpacked** and choose the unzipped **carmia-capture** folder.

A copy installed this way doesn't update itself. It checks your Carmia for a newer version when you open it from the toolbar and when you start capturing. When there is one, its popup shows **Carmia Capture X is available**, and the capture bar mentions it once a session. To update:

1. Select **Download** in the popup.
2. Unzip the download, and replace the files in your Carmia Capture folder with the new ones.
3. Select **Reload** in the popup. The popup then says **Updated to X**.

Reload waits while you're capturing: it would end the session, so finish first. To check now, open the popup's menu (**☰**) and select **Check for updates**.

## Connect it to Carmia

1. Sign in to your Carmia in the same browser, as you normally do.
2. Select the Carmia Capture icon in Chrome. On web.carmia.io, that's all: it connects by itself.
3. On any other Carmia, enter its address (opening the popup on a Carmia page fills it in) and select **Connect**. Chrome asks you to let Carmia Capture reach it. Allow it.

Carmia Capture works as whoever is signed in to Carmia in this browser, and can do nothing you couldn't do yourself. It never sees your password or your sign-in: Chrome adds that to its requests. When you sign out of Carmia, Carmia Capture is signed out too. If that happens while you're capturing, the bar offers **Sign in**, and you can carry on afterward.

**Disconnect**, in the popup's menu, stops it from using your sign-in until you connect again.

### Connect with a token instead

Use a token if you're signed in to Carmia as someone else in this browser, or if your Carmia Capture is older than 0.7.0:

1. In Carmia, open **AI connections** and create a **personal token** (name it "Carmia Capture").
2. In the popup, enter your Carmia address, open **Use a personal token instead** and paste it.

Delete the token in **AI connections** to disconnect the extension everywhere. If you're also signed in to Carmia as the same person, the popup offers **Use my sign-in instead**, which removes the token from the extension.

## Site access

Carmia Capture doesn't ask to read every website when you install it. The first time you capture a site, a **Grant site access** page opens next to your tab:

- **Allow on this site** lets it capture that site (Chrome asks you to confirm). Your tab then gets the capture bar.
- **Allow on all sites** works everywhere from then on. It's also what lets Carmia Capture take **screenshots** in any tab, and copy pictures and fonts a page loads from other sites. (Chrome only lets an extension take pictures of a tab when it has access to all sites, or just after you've selected its toolbar icon.)

If a page loads pictures or fonts from a site Carmia Capture can't reach, the bar says so and offers **Grant site access** for those sites. While your tab is on a site without access, the extension's icon shows a red **!**. You can remove access any time in Chrome's extension settings.

## Capture

1. Open the app you want to capture, in the tab where you'll work.
2. Select the Carmia Capture icon, choose a **collection** (or make a new one) and **how to capture**, then select **Start capturing this tab**.
3. A bar appears at the bottom of the page. Use the app as usual. Select **Finish** when you're done.

The bar is never part of a capture. Moving between pages keeps the session going, and so does a new tab or popup window the app opens: the bar moves there, and comes back when you close it.

With **Click to capture**, clicks inside frames (embedded pages, even from other sites) are captured and marked too.

### Ways to capture

Choose one when you start; you can switch on the bar at any time.

| Mode | What it does |
|---|---|
| **Click to capture** (recommended) | Every click saves the screen *as it was just before the click*, and marks what you clicked. If the page is still loading when you click, the bar says "Waiting for the page to finish loading…" and holds your click (up to 5 seconds) until it has loaded, captures, then passes the click on to the app. Select **⏸** on the bar to pause (the bar says "Click to capture paused. Click ▶ to resume capturing"), and **▶** to resume. |
| **Manual capture** | Nothing is captured until you ask: the bar's **Capture** button, **Shift+click** or the shortcut (**Alt+Shift+C** unless you change it). |
| **Screenshot** | A picture of the visible part of the page (without the bar), with the bar's **Screenshot** button, Shift+click or the shortcut. |
| **Click to screenshot** | A picture on every click. |

Screenshots are pictures: you can't edit their words the way you can a captured page. Use them for things a web capture can't hold, such as a video playing or a remote desktop. (Recording video is coming later.)

In every mode:
- **Shift+click** captures and marks what you clicked, *without clicking it*: the app never sees that click. Use it to capture a screen without moving on, or to capture a link without leaving the page.
- **Alt+Shift+C** (**Option+Shift+C** on a Mac) captures the screen as it is now. Use it for screens you don't click on, such as an open menu or a hover. To use different keys, open **Settings → Shortcuts** in Carmia Capture and select **Change the keys in Chrome**. (Ctrl+Shift+C isn't used: Chrome keeps it for opening DevTools.)

A hint on the bar reminds you of the shortcuts; select **×** to hide it, or turn it off for good under **Settings → Capturing**.

### Move the bar

Drag the capture bar anywhere on the page when it's in your way. It stays where you leave it, on every page, until you move it again. Double-click its handle (the dots on the left) to put it back.

Without dragging: select the handle and use the arrow keys (**Home** puts it back), or choose **Move bar to the top** in the bar's menu (**⋯**).

### Capture in another tab

One session can take in several websites. To go on in a tab you have open, do any of these:

- Select **Tabs** on the capture bar, then the tab you want.
- Go to the tab, select the Carmia Capture icon and choose **Capture this tab**.
- Go to the tab and press **Alt+Shift+C**. The bar moves there; press it again to capture.

Everything still goes into the same collection. If Carmia Capture doesn't have access to the new site yet, it asks you to allow it. Closing that tab brings the bar back to the one before.

### This session's captures

Select the captures button (**▦**) on the bar to see this session's captures, with thumbnails and what you clicked on each. Select one to see it larger, or **Delete capture** if you didn't mean to take it. **Open in a new tab** shows the capture itself in Carmia, while capturing goes on where you were.

The pictures here are only previews, kept in the browser's memory until you finish. In a long session the oldest ones go back to their small size. The captures themselves are always complete.

### Screen size

The size of the page decides the size of every capture, so the screens of one collection should match. **Screen size** in the bar's menu (**⋯**), which shows the page's size, such as **1280 × 800**, opens a panel where you can enter a width (320–3840) and height (240–2160), see the aspect ratio, pick the **Collection** size or a common one, and select **Resize**: Carmia Capture resizes the window so the page is exactly that size.

When a session starts in a tab whose size differs from the collection's, the bar asks **Resize to match collection?** once. Pages larger than 1440 × 900 get a "Screen size larger than recommended" notice: large captures look small in a course. A collection's screen size is set by its first capture; change it on the collection's page in Carmia (**Screen size**).

### Finish or cancel

- **Finish** ends the session and opens the collection in Carmia (in the same tab if you started there). Your captures are saved as you take them.
- If the collection is deleted while you're capturing, the bar says so and keeps your new captures. Choose **New collection** or **Choose another**, and they're saved there.
- **Cancel session**, in the bar's menu (**⋯**), asks "Cancel session?". The captures you've taken so far are kept either way: **Continue capturing** goes back, **Cancel capturing** ends the session where you are.

### Settings

Open the popup's menu (**☰**, top right) or the bar's (**⋯**) and choose **Settings**. They open in a tab of their own, with a menu down the side:

- **Capturing**: the way to capture that's chosen when you open the popup, and whether the bar shows its **Shortcut reminder** and **Suggestions** (such as matching the screen size).
- **Shortcuts**: the keys that capture, and how to change them.
- **Connection**: which Carmia your captures go to, and as whom.
- **Site access**: the sites you've let Carmia Capture reach. **Remove** takes one away; it asks again the next time you capture there. **Every site** stops it from asking, and lets it take screenshots.
- **Compatibility**: for an app that doesn't load or capture well. See [Compatibility settings](#compatibility-settings).
- **Help**: the log to send when something goes wrong.
- **About**: the version you have, and updates.

Changes save by themselves.

### Start from Carmia

You can also start from Carmia instead of the extension's icon. Open a collection, select **Capture more**, check the app's address, choose how to capture and select **Start capturing**. The app opens in the same tab with the capture bar, and **Finish** brings you back to the collection.

This is also how an AI assistant that can use your Chrome (such as Claude in Chrome) captures for you. Ask it to capture a task in your app: it opens the start page, starts the capture, and clicks through while you watch. The capture bar stays on screen the whole time, and you can select **Finish** yourself at any point.

Only Carmia's own start page can start a capture, and only with a real click. Other websites, and scripts on any page, can't start one.

## Which sites can be captured (owners)

In **Admin → Settings → Carmia Capture**, owners can list:
- **Only these sites**: if you fill it in, people can capture only these sites;
- **Never these sites**: sites nobody can capture, such as email or banking.

Enter host names, one per line. A name covers its subdomains: `example.com` covers `app.example.com`. Carmia Capture applies the lists when a session starts (the bar says "Capturing is off on this site" and won't capture there), and Carmia refuses captures from those sites whatever sends them.

## What's captured, and what isn't

Captured:
- the page as you see it, including styles and fonts (also styles and fonts an app adds from script);
- open menus, dialogs and popovers, and text you've typed;
- checked boxes and chosen options, and which field had focus;
- hover effects: a screen captured with the shortcut keeps what the pointer was over, and every hover style still works in the editor's **Force hover**;
- scroll positions, and content inside web components and frames, including frames from other sites;
- images the app made in the browser (such as previews), and files it loaded only from script.

Changed on the way in:
- Charts drawn on a canvas (3D ones too), and the current frame of a video, become pictures.
- Animations started from script are captured where they were.

Left out:
- scripts and anything that would run;
- **passwords** (always emptied).

Use a **demo or training account** where you can. A capture holds everything on the screen: hiding or blurring something later doesn't remove it.

## Your captures

**Captures** in the sidebar lists your collections. Open one to see its screens in order. Open a screen to look at it full size. The outlined element is what you clicked next (on a screenshot, a ring marks where you clicked). Hover works, but nothing in a capture navigates or submits.

Your AI assistant can work with captures too, through **AI connections**: list your collections, look at any screen, see what was clicked on each ("screen 3: the **Add user** button"), search every screen's words, and rename or reorder screens. It can't take captures; you do that in Chrome.

To change a capture (its words, images, or anything that shouldn't be shown), open it and select **Edit capture**.

### Delete and restore

Owners, and whoever made it, can delete a collection or a screen. Carmia asks first, and names any courses that show pictures taken from it. Those pictures stay in the courses.

What you delete goes to **Captures → Deleted** for 30 days, with every version and edit. **Restore** puts a collection back with its screens, or a screen back in its place. **Delete forever** can't be undone. The extension's **Delete capture** works the same way.

## Use a screen in a course: Save as image

Open a screen and select **Save as image**. Name it, give it alt text, pick a folder in the image library if you like, and select **Save image**. The image is exactly what the screen shows at that moment: scroll a list, a panel or the page first, and that's what's saved, with your edits, at high resolution. A preview shows it before you save. You can do this from the editor too, where your unpublished changes are included. It's then in the **Image library**, where designers add it to courses like any other image. **Open in image library** shows it there, with a link back to its screen.

The image shows the version of the screen it was saved from. After you edit or recapture the screen, the image library says a newer version exists.

### Update the courses that use it

When courses use an image saved from an older version of a screen, the screen's page says so: "3 courses show an older version of this screen." Select **Update courses**. Carmia saves the screen's current version as a new image (same name, alt text, folder and click outline, scrolled to the same place) and puts it in place of the old one everywhere those courses use it.

Each course shows the new image straight away, and its owner reviews it before the course goes out again:

1. The course's owner gets a notification. In the editor, **Image updates** shows each change before and after, with **Keep** and **Revert**.
2. **Sign off** keeps everything still waiting. Until then the course can't be published to an LMS, a share link or a live package, so learners never see an unreviewed screen.
3. If the course has [live packages](/help/live-packages), the panel then offers **Publish to live packages**. Learners get the new screens at their next launch, with no new upload, and their progress carries over.

Courses you can't edit are left as they were and listed, so you can ask their owners. Your AI assistant can do the same with `update_capture_courses`.

## Find screens that need recapturing

**Captures → Screens by age** lists every screen, the longest since it was taken first, with:

- when it was last taken (captured or recaptured; edits don't count, because they don't check the app);
- how many courses use it, and how many of those still show an older version;
- how many live packages those courses feed, so you can see how many learners an outdated screen reaches.

Filter by collection, by age (30, 60, 90 or 180 days or more) and to screens used in courses. Each row offers the next step: **Recapture**, **Update courses** when a course is behind, or **Compare recapture** when one is waiting.

### Reminders

On a collection's page, **Recapture reminders** sends you a notification when its screens haven't been recaptured for 30, 60, 90 or 180 days. The notification goes to whoever made the collection and to the organization's owners, at most once per period, and opens **Screens by age** filtered to that collection. Screens with a recapture waiting don't count. Turn email or Slack delivery on or off under **Settings → Notifications** ("Screens to recapture").

## Keep screens up to date: Recapture

When the app changes, take its screens again without redoing your edits.

1. Open a screen and select **Recapture** (or **Recapture** in the editor's **Swap capture** menu). To retake a whole collection, select **Recapture all** on the collection's page.
2. Select **Start recapturing**. The screen's page opens with the capture bar, which says which screen you're on ("Recapturing screen 3 (1 of 5)"). **Manual capture** is chosen for you, so nothing is captured until you're ready.
3. Make the page look the way the screen did: open the same menu, select the same row. Then select **Recapture** on the bar (or press **Alt+Shift+C**). The bar says how many of the screen's edits carried over, then moves on to the next screen. **Go to its page** opens the next screen's page; **Skip** leaves a screen as it is.
4. Select **Finish**. Carmia opens the comparison: **Before / after** lays the recaptured screen over the current one, with a divider to drag (or move with the arrow keys); **Side by side** shows them next to each other.

   ![Comparing a recaptured screen: the current Users page left of the divider, the recaptured one with an Invite user button and a Last sign-in column on the right, and 3 of 3 edits carried over](/help/recapture-compare.png "Before / after")

5. Select **Keep new screen**, or **Discard new screen**. After **Recapture all**, **Review recaptures** lists every screen waiting, with **Keep all**.

Your edits carry over: changed text, hidden, blurred and redacted parts, replaced images, inserted content and the rest. Carmia finds each edited element again on the new screen, by its text, attributes and place. An edit whose element isn't on the new screen any more is listed as **not carried over** (it's never moved onto a different element), so you can redo it in the editor. Unpublished editor changes carry over too.

A kept screen is a new version: the old one stays in the editor's **View changes**, where you can restore it. Until you keep it, nothing changes for anyone looking at the screen.

## Compatibility settings

Open **Settings → Compatibility** in Carmia Capture. Try these if an app doesn't load while you capture, or its captures don't look right. They apply from the app's next page load (reload the page after changing one). The menu shows how many you've changed, and **Back to the usual settings** undoes them all.

- **Allow service workers.** While you capture, apps can't install a *service worker* (a script that answers the app's requests from its own cache, where Carmia Capture can't see them). Apps carry on without one. Turn this on if the app stops working while you capture.
- **Open popups as tabs.** Popup windows the app opens (sign-in, help, pickers) open as normal tabs instead, so they're captured at full size.
- **Retry redirected files.** Some files come through a redirect to another site and are refused when fetched again with your cookies. With this on, Carmia Capture retries them without cookies and without an `Origin` header.
- **Turn off all page helpers.** To see everything an app draws, Carmia Capture adds small helpers to the app's pages while you capture: they keep fonts and images the app creates from script, the pixels of 3D (WebGL) canvases, hidden parts of web components, and styles written by script. They don't change what the app does. If an app misbehaves only while you capture, turn them all off here, or one at a time under **One at a time**. The service-worker block is one of them.

### Save a debug bundle

For a problem that's hard to explain, turn on **Save a debug bundle** under **Settings → Help**. After your next capture, Carmia Capture downloads a bundle and turns this off again. It holds a copy of the page (Chrome asks once for permission to save pages), the capture, a log of each step and the list of files the page loaded. Send it to your Carmia administrator with a description of the problem. It contains the captured screen, so share it only with people who may see it.

### What Carmia Capture can do in Chrome, and why

- **Read and change data on websites:** to capture the app you choose, in the tab you choose, signed in as you.
- **Scripting:** to show the capture bar and read the page, and, only during a session and only on the sites that tab visits, to add the page helpers above.
- **Web requests and navigation:** to notice the files the captured tab loads (so short-lived links are copied in time) and the new tabs it opens.
- **Declarative Net Request:** during a session only, header rules that let frames in the captured tab load and let Carmia Capture fetch the app's files the way the app does. They're removed when the session ends.
- **Offscreen document:** a hidden page that fetches a file again when the extension's background can't.
- **Page capture** (optional, asked when you turn on **Save a debug bundle**): the MHTML copy in a debug bundle.

## Troubleshooting

### Get the log

Carmia Capture keeps a log of what it did in the last 7 days, so there's nothing to turn on before a problem happens. To send it to someone who can help:

1. Select the Carmia Capture icon in Chrome, open its menu (**☰**) and choose **Get help**. Error messages on the capture bar have a **Get help** button too.
2. Select **Download log** or **Copy log**. **See what's in the log** shows it first.
3. Send it to whoever runs your Carmia, or choose **report a problem on GitHub** and add it there. GitHub reports are public.

The log stays on your computer until you send it. It leaves out your captures, page titles, full page addresses, your name, your email and your token. Sites appear as site-1, site-2 and so on, unless you turn on **Include site names**. **Clear log** deletes it.

### Common problems

**"That token isn't valid any more."** Personal tokens stop working when they're deleted, when your account is suspended, or when an owner turns off **AI access** for the organization (or for viewers). Viewers can't capture.

**A picture or font is missing.** The extension copies every file the page uses, signed in as you. A file it couldn't copy (for example, an expired link) is counted in the "couldn't be copied" message on the bar. If the files come from a site Carmia Capture has no access to, the bar offers **Grant site access** for it. Capture the screen again once it loads.

**No capture bar appears.** Chrome doesn't let any extension work on the Chrome Web Store, on its own pages (such as settings and new tabs) or in its PDF viewer, so start on the app you want to capture. Elsewhere, Carmia Capture needs access to the site: look for the **Grant site access** tab, or the red **!** on the extension's icon, and allow it.

**"Screenshots need access to all sites."** Chrome only lets an extension take pictures of a tab when it can access all sites, or just after you select its toolbar icon. Select **Allow screenshots** on the bar, then **Allow on all sites**. (Without it, the capture list shows step numbers instead of thumbnails.)

**"Resize" doesn't make the exact size.** Chrome can't make a window larger than your screen, and page zoom changes the size a page sees. Reset the zoom (Ctrl+0) or choose a smaller size.

**A frame is an empty box.** Frames are captured by asking each one for its own copy. A frame that doesn't answer within a few seconds (it was still loading, or the page blocks extensions in it) stays empty. Wait for it to load and capture again.

**Fonts or images the app made itself are missing.** These are kept by the page helpers. Check that **Disable page patches** is off (and the font and blob helpers are on), reload the app's page, and capture again. Helpers can't see what a page did before they were added, so a page that was already open when you started may need a reload.

**The app stops working, or won't sign in, while you capture.** Turn on **Allow service workers**, then try **Disable page patches**. Sign-in in a popup window: try **Popup window compatibility**.

**Something looks different from the app.** Turn on **Verbose logging**, capture the screen again and send the debug bundle, with the capture's address and a description, to your Carmia administrator. Apps that draw everything on a canvas capture as a picture.
