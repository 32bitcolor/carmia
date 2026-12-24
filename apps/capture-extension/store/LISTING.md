# Chrome Web Store listing: Carmia Capture

Everything to paste into the Chrome Web Store developer dashboard, tab by tab. Images are in this folder.
Upload package: `pnpm --filter @carmia/capture-extension run store` (writes `store/carmia-capture-<version>.zip`).

## Package

Upload `carmia-capture-<version>.zip`. The manifest's version must be higher than the last one published.

## Store listing

**Name** (from the manifest): Carmia Capture

**Summary** (132 characters max; from the manifest's description):
> Capture screens of any web app as editable HTML for Carmia courses, kept up to date.

**Description:**

> Screenshots in software training go stale every release. Carmia Capture keeps them current.
>
> Carmia Capture saves the screens of any web app as real web pages, not flat pictures. They stay sharp at any size. You can change any word without retaking the screenshot, and recapture the screen when the app changes.
>
> CAPTURE AS YOU CLICK
> • Use the app as usual: every click saves the screen just before the click, and marks what you clicked.
> • Prefer to choose? Capture with the bar's button, Shift+click, or a keyboard shortcut you can change (handy for open menus).
> • Sessions follow you across pages, new tabs and pop-up windows. The capture bar is never in the capture.
> • Need a plain picture instead (a video or a remote desktop)? Switch to screenshot mode at any time.
>
> EDIT WITHOUT RETAKING
> In Carmia, change any text on a captured screen, hide or blur personal details, replace images, and keep dates current. Then save the screen as a high-resolution image for your course.
>
> RECAPTURE WHEN THE APP CHANGES
> Take a screen, or a whole collection, again. Carmia carries your edits over to the new screen and lists any it can't place. Compare the old and new screens with a before-and-after slider, then keep or discard the new one.
>
> PRIVATE BY DESIGN
> • Captures go only to the Carmia server you connect: one you or your organization run.
> • The extension asks for access to a site only when you first capture it, and only with your OK.
> • No analytics, no ads, no tracking.
>
> GETTING STARTED
> 1. Sign in to your Carmia in the same browser.
> 2. Select the Carmia Capture icon, enter your Carmia address and select Connect.
> 3. Open the app you're documenting, select the icon, choose a collection, and start capturing.
>
> Carmia Capture needs a Carmia server. Carmia is free, open-source course authoring that you host yourself: https://www.carmia.io
> Help: https://web.carmia.io/help/web-captures
> Source code: https://github.com/32bitcolor/carmia

**Category:** Productivity → Workflow & Planning (or "Tools")
**Language:** English (United States)

**Graphic assets:**
- Store icon: `store-icon-128.png` (96×96 art on a 128×128 transparent canvas, as the Store asks)
- Screenshots (1280×800), in this order:
  1. `screenshot-1-capture-bar.png`: capturing a web app
  2. `screenshot-2-capture-editor.png`: changing the words on a capture
  3. `screenshot-3-recapture-compare.png`: comparing a recaptured screen before and after
- Small promo tile (440×280): `promo-small-440x280.png`
- Marquee promo tile (1400×560): `promo-marquee-1400x560.png`
- Every screenshot and promo image is 24-bit PNG with no alpha, as the Store asks (only the icon is transparent)

**Additional fields:**
- Official URL: https://www.carmia.io (after the site is verified in Search Console)
- Homepage URL: https://www.carmia.io
- Support URL: https://github.com/32bitcolor/carmia/issues

## Privacy practices

**Single purpose:**
> Carmia Capture captures screens of web apps and sends them to the user's own Carmia server, so they can be used as screenshots in courses and recaptured when the app changes.

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Saves the connection to the user's Carmia server (its address, and an access token if the user chose to paste one), their capture settings, and the state of the current capture session. |
| `scripting` | Injects the capture code into the tab the user is capturing, only during a capture session the user starts, to save the screen as HTML. |
| `activeTab` | Captures the tab the user is on when they press the shortcut or click the toolbar icon. |
| `tabs` | Follows the capture session across the tabs and pop-up windows the captured app opens, and takes the visible-tab screenshot that goes with each capture. |
| `webRequest` | During a capture session, notes the images, fonts and stylesheets the captured tab loads, so the capture can include copies of them and looks the same later. Requests are only observed, never blocked or changed. |
| `webNavigation` | Detects when the captured tab or one of its frames navigates, so the capture code is added to the new page during a session. |
| `declarativeNetRequestWithHostAccess` | During a capture session only (session rules, removed when it ends): lets frames inside the captured tab load so they appear in the capture, and sends the captured site's address as Referer when the extension copies that site's images, as the page itself does. |
| `offscreen` | Copies page files that the service worker can't read itself (blob: URLs) while saving a capture. |
| `pageCapture` (optional) | Asked for only when the user turns on "Save a debug bundle" (Settings, Help): saves the page as MHTML into a debug bundle that's downloaded to the user's computer. |
| Host permissions (`https://web.carmia.io/*`, optional `<all_urls>`) | The extension talks to the user's Carmia server, and captures the sites the user chooses. It asks for each site at the moment the user starts capturing it; nothing is granted at install beyond the default Carmia address. |

**Remote code:** No, I am not using remote code. (All code is in the package; nothing is loaded or evaluated from elsewhere.)

**Activity log (0.6.0):** kept in `storage` on the user's computer for 7 days, for problem reports the user chooses to send. It holds no captured content, titles, full addresses or tokens, and is never sent by the extension, so the data-usage answers below don't change.

**Data usage:** check these, and only these:
- **Authentication information:** the access token for the user's own Carmia server, if they choose to use one. (By default requests use the browser's own sign-in to that server, which the extension can't read.)
- **Web history:** each capture records its page's address, title and time (captured pages only).
- **User activity:** Click to capture records which element was clicked, and where.
- **Website content:** the screens the user chooses to capture.

Certify all three:
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** https://www.carmia.io/privacy/

## Distribution

- Visibility: **Public** (or **Unlisted** for a first trial: installable by link, not searchable)
- Regions: all
- Payments: free

## Notes for the reviewer (Test instructions tab)

> Carmia Capture needs a Carmia server to connect to. Carmia is self-hosted, open-source course authoring. To test: install Carmia with the one-line installer (https://www.carmia.io → Self-host), sign in to it, enter its address in the extension's popup and select Connect, then open any website and select "Start capturing".

(Or provide a reviewer account on a test server here; never put the real owner account's password in this field.)
