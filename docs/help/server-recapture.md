---
title: Server recapture and app connections
summary: Let Carmia's server sign in to your app, once, and recapture its screens for you. You sign in yourself in a live view (single sign-on, password, push or a code); Carmia keeps only the signed-in session, and every recapture waits for your review.
section: Screenshots and images
order: 3
---

**Server recapture** lets Carmia's own browser, on the server, open your app and recapture screens without you clicking through it in Chrome. It's off until an owner turns it on.

With it, you can:

- **connect apps**: sign Carmia's server in to each app, see whether the session is still signed in, and get a notice when it isn't;
- **capture new screens in Carmia**, from a live view of your app, or by address through an AI assistant;
- **recapture screens from the server**, one or a whole collection, when you ask or on a schedule.

## Turn it on

An owner goes to **Admin → Settings → Server recapture** and turns on **Turn on server recapture**. Turning it off stops every check at once. Saved sessions are kept until someone deletes the connections. Whoever runs the server can also turn the feature off for every organization (`SERVER_RECAPTURE=off`).

The **Carmia Capture** site rules in the same Settings page apply to app connections too. An app on a blocked site, or outside the allowed list, can't be added.

## Add an app

1. In **Captures**, choose **App connections**.
2. Under **Add an app**, give it a name and its **start page**. Choose a page that needs signing in, such as the app's home page.
3. Optional: under **More options**, list **the app's sites** (for example `example.com`, which includes `console.example.com` and its other subdomains) and the screen size. The start page's site always counts.
4. Choose **Add and sign in**.

## Sign in

A live view of the app opens in Carmia. It's a real browser on the server: click into it and sign in as you normally would.

- **Single sign-on** works, including identity providers on other sites. Only the app's own sites' session is kept.
- **Passwords and codes**: type them into the view. Carmia sends what you type straight to the app and doesn't store or log it.
- **Push approval** on your phone works too.
- **Passkeys and security keys** can't reach a browser on another machine. Use push approval or a code for the account you connect.
- Paste works. **Back** and **Reload** are above the view. Every key goes to the app while the view has focus, Tab included. Press **Shift+Escape** to leave the view with the keyboard.

When the app shows its signed-in page, choose **I'm signed in**. If the view still looks like a sign-in page, Carmia says so and keeps the view open; you can finish signing in, or choose **Save anyway**. Carmia saves only the app's session (its cookies and storage), encrypted, and closes the view. A view left alone for 10 minutes closes by itself.

**Next time, it opens signed in.** Choose **Open …** on the app's page: Carmia uses the saved session, or signs in with your [saved sign-in](#saved-sign-in-optional) first, and shows you the app. It's the real app, so what you click there really happens. **Save and close** keeps the session; **Use a different account** starts again from the sign-in page. Only the person whose account it is can open the app this way. Anyone else who manages the connection gets the sign-in page.

**On a phone**, tap a field in the view, then **Keyboard** to type. **Zoom**, **Up** and **Down** help you get around.

Use a dedicated training or demo account where you can. Carmia's server browser acts as whoever signs in.

## Signed in, signed out and Reconnect

Each app's page shows its state:

- **Signed in**: the session works.
- **Signed out**: the app ended the session.
- **Not signed in yet**.

Carmia checks each signed-in app about once a day. It opens the start page with the saved session, without clicking anything. Apps whose sessions last while they're used stay signed in longer this way. **Check now** checks straight away.

When a check finds the app signed out, whoever added the app, whoever signed it in, and the owners get a **Reconnect to …** notification. It opens the sign-in view directly. Turn email or Slack delivery on or off under **Settings → Notifications** ("Apps to reconnect").

## Saved sign-in (optional)

Some apps end sessions every day or so, and Reconnect each time gets old. An owner can let connections keep a **saved sign-in** as well: a username, password and authenticator secret. Carmia then signs in again by itself whenever the session ends, during daily checks and before recaptures.

This is a trade-off. Whoever controls your Carmia server could use a saved sign-in to sign in to that app as that account, without its multi-factor prompt. So:

- It's **off** until an owner turns on **Allow saved sign-ins for app connections** in **Admin → Settings → Server recapture**. Turning it off **deletes every saved sign-in** straight away.
- Use an account made for capturing, with only the access screenshots need. Not your own admin account.
- Saved values are encrypted, and are never shown again, not even to whoever saved them. You can only replace or remove them. AI assistants can't read them either.
- Carmia types them only into secure (https) pages on the app's own sites, and only into username, password and six-digit code fields. If the app sends sign-in elsewhere (single sign-on through another site), or asks for push approval or a CAPTCHA, the saved sign-in can't help: use live sign-in.
- Every automatic sign-in is in the audit log ("Signed an app connection in with its saved sign-in"), and so is every save and removal. The log records what changed, never the values.

To save one, open the app's page and fill in **Saved sign-in**:

1. **Username or email** and **Password**.
2. Optional: **Authenticator secret**, if the app asks for a six-digit code. This is the setup key the app shows when you add it to an authenticator app (often under "Can't scan the code?"), or the `otpauth://` link inside its QR code. Carmia makes the codes from it. Only 6-digit, 30-second codes are supported, which is what nearly every app uses.
3. Choose **Save sign-in**, then **Check now** to try it. If it doesn't work, the page says how far it got.

If a saved sign-in fails, Carmia doesn't keep trying, because repeated failures can lock the account. Recaptures and the live view leave it alone until you press **Check now** or save it again; only the daily check tries it once more.

Changing the app's site or sites deletes the saved sign-in, so it can never be typed into a site it wasn't saved for.

To change one value, fill in only that field: blank fields keep what's saved, if you're the one who saved it. Anyone else has to enter everything. Type `-` as the authenticator secret to remove just that.

If the account's authenticator is already set up on your phone, you can't read its secret back out. Add Carmia as a second authenticator where the app allows it, or set the account's authenticator up again and save the new secret here as well as on your phone.

## Collections and apps

On a capture collection's page, **Server recapture** chooses the app its screens come from. Choose **None (Chrome only)** to keep recapturing in Chrome only.

## Capture new screens in Carmia

You don't need Chrome or the extension for this.

1. On a collection's page, choose **Capture in Carmia**. Or open the app from its page under **App connections**.
2. In the live view, go to the screen you want. Open a menu or dialog if you want it in the capture.
3. Choose the collection, name the screen if you like, and choose **Capture this screen**.
4. Open the captured screen from the link to check it, then carry on to the next one.

The screen is the same editable web page Carmia Capture makes in Chrome. It shows your real account's data, so check it for names, emails and anything else that shouldn't be in a course, and edit those out.

**AI assistants** can capture screens by address: `list_app_connections`, then `capture_from_server`. Carmia opens the page and captures it without clicking anything, so menus and dialogs need the live view. Only owners, and whoever added the app or signed it in, can capture new screens this way.

## Recapture from the server

With the collection's app chosen and signed in:

- On the collection's page, choose **Recapture all from server**. It runs in the background: you can leave the page, and you get a notification if anything changed.
- On a screen's page, **From server** recaptures just that screen.

The server captures screens exactly as Carmia Capture does in Chrome: the same editable web page, with the app's pictures, fonts and styles copied. It uses the screen's own size, and goes back to where the page was scrolled.

### Menus and dialogs

A screen's address opens most screens. For one you reached by clicking, such as an open menu, the server repeats the clicks you made on the way there, starting from the last screen with its own address. It finds each button again by its name and what's around it, so it copes when a page has been rearranged.

It repeats a click **only when it clearly just opens something**: a menu, a tab, a dialog, a link. It never presses anything that looks like it changes something, such as Save, Delete, Send or Submit, and it leaves alone any button it can't make sense of. While it's repeating clicks, Carmia also blocks requests that would change something in the app. These safeguards are strong but can't foresee every app, so connect an account made for capturing, with only the access your screenshots need.

When it can't get to a screen, the report says which click stopped it and why, with a picture of the page, and offers **Recapture in Chrome**. This also happens to screens where you typed something first: typing isn't repeated.

### The report

Each run has a page that lists every screen:

- **Changed**: it waits in **Review recaptures**. Your edits are carried over where their elements are still there. Compare the old and new screen, then keep or discard it. The report names the courses that use it.
- **No change**: nothing to do. It counts as checked in **Screens by age**.
- **Not recaptured**: why, and where it stopped.
- **Skipped**: a recapture of it is already waiting for review.

Nothing changes in your screens or courses until you keep a recapture. If the app signs Carmia out, the run stops and offers **Reconnect**.

### On a schedule

On the collection's page, set **Do this by itself** to **Every week** or **Every 30 days**. Carmia then recaptures the collection and tells you only when something changed or couldn't be reached. While the app is signed out, it waits until someone reconnects it.

AI assistants can do the same with `recapture_from_server` (one screen) and `recapture_collection_from_server` (a whole collection, and how it went).

## Who can do what

- **Editors** can add apps, and sign in, change and delete the ones they added.
- **Owners** can do this for every app.
- **Viewers** don't see app connections.

Changing an app's site or sites signs it out, because the saved session belonged to the old ones. Deleting a connection deletes its session at once. The audit log records apps added, changed, signed in and deleted.
