---
title: Capture your app with Carmia Capture
summary: Capture screens of any web app as real, editable web pages with the Carmia Capture extension for Chrome. Each click marks what to click next.
section: Building courses
order: 15.4
---

**Carmia Capture** is a Chrome extension. It saves the screens of a web app you're using as real web pages, not pictures:

- They stay sharp at any size.
- Every word is text you can find, edit and translate.
- Menus and hover effects still respond to the pointer.

Nothing in a capture runs: scripts are left out and captures never contact the app again. That's why a captured screen keeps working after the app changes.

You capture in your own browser, signed in as you normally are. Carmia never needs the app's passwords or an account of its own.

## Install the extension

1. [Download Carmia Capture](/downloads/carmia-capture.zip) and unzip it.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
3. Select **Load unpacked** and choose the unzipped **carmia-capture** folder.
4. Pin it: select the puzzle icon in Chrome's toolbar, then the pin next to **Carmia Capture**.

The extension also works in Microsoft Edge and Brave (load it the same way from their extensions pages).

## Connect it to Carmia

1. In Carmia, open **AI connections** and create a **personal token** (name it "Carmia Capture").
2. Select the Carmia Capture icon in Chrome. Enter your Carmia address (such as `https://web.carmia.io`) and paste the token.

The token lets the extension add captures for you and nothing else that you couldn't do yourself. Delete it in **AI connections** to disconnect the extension everywhere.

## Capture

1. Open the app you want to capture, in the tab where you'll work.
2. Select the Carmia Capture icon, choose a **collection** (or make a new one), and select **Start capturing this tab**.
3. A bar appears at the bottom of the page. Use the app as usual:
   - With **Click to capture** on, every click saves the screen *as it was just before the click*, and marks what you clicked. That's the next step of a simulation.
   - **Capture**, or **Ctrl+Shift+C** (**Cmd+Shift+C** on a Mac), saves the screen as it is now. Use it for screens you don't click on, such as an open menu or a hover. While you capture, this shortcut replaces Chrome's "inspect element" in that tab only. **Alt+Shift+C** works too.
4. Select **Finish** when you're done. Carmia opens the collection.

The bar is never part of a capture. Moving between pages keeps the session going, and so does a new tab or popup window the app opens: the bar moves there, and comes back when you close it.

With **Click to capture**, clicks inside frames (embedded pages, even from other sites) are captured and marked too.

### Start from Carmia

You can also start from Carmia instead of the extension's icon. Open a collection, select **Capture more**, check the app's address and select **Start capturing**. The app opens in the same tab with the capture bar, and **Finish** brings you back to the collection.

This is also how an AI assistant that can use your Chrome (such as Claude in Chrome) captures for you. Ask it to capture a task in your app: it opens the start page, starts the capture, and clicks through while you watch. The capture bar stays on screen the whole time, and you can select **Finish** yourself at any point.

Only Carmia's own start page can start a capture, and only with a real click. Other websites, and scripts on any page, can't start one.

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

**Captures** in the sidebar lists your collections. Open one to see its screens in order, and open a screen to look at it full size. The outlined element is what you clicked next. Hover works, but nothing in a capture navigates or submits.

Your AI assistant can work with captures too, through **AI connections**: list your collections, look at any screen, read the steps ("step 3: click the **Add user** button"), search every screen's words, and rename or reorder screens. It can't take captures; you do that in Chrome.

Editing captures (changing text, replacing images, removing what shouldn't be there) and turning them into guided simulations in a course are coming next.

## Advanced settings

Select the Carmia Capture icon and open **Advanced**. Try these if an app doesn't load while you capture, or its captures don't look right. They apply from the app's next page load (reload the page after changing one).

- **Allow service workers.** While you capture, apps can't install a *service worker* (a script that answers the app's requests from its own cache, where Carmia Capture can't see them). Apps carry on without one. Turn this on if the app stops working while you capture.
- **Disable page patches.** To see everything an app draws, Carmia Capture adds small helpers to the app's pages while you capture: they keep fonts and images the app creates from script, the pixels of 3D (WebGL) canvases, hidden parts of web components, and styles written by script. They don't change what the app does. If an app misbehaves only while you capture, turn them all off here, or one at a time in the list below it. The service-worker block is one of them.
- **CORS redirect compatibility.** Some files come through a redirect to another site and are refused when fetched again with your cookies. With this on, Carmia Capture retries them without cookies and without an `Origin` header.
- **Popup window compatibility.** Popup windows the app opens (sign-in, help, pickers) open as normal tabs instead, so they're captured at full size.
- **Verbose logging.** After your next capture, Carmia Capture downloads a debug bundle and turns this off again. The bundle holds a copy of the page (Chrome asks once for permission to save pages), the capture, a log of each step and the list of files the page loaded. Send it to your Carmia administrator with a description of the problem. It contains the captured screen, so share it only with people who may see it.

### What Carmia Capture can do in Chrome, and why

- **Read and change data on websites:** to capture the app you choose, in the tab you choose, signed in as you.
- **Scripting:** to show the capture bar and read the page, and, only during a session and only on the sites that tab visits, to add the page helpers above.
- **Web requests and navigation:** to notice the files the captured tab loads (so short-lived links are copied in time) and the new tabs it opens.
- **Declarative Net Request:** during a session only, header rules that let frames in the captured tab load and let Carmia Capture fetch the app's files the way the app does. They're removed when the session ends.
- **Offscreen document:** a hidden page that fetches a file again when the extension's background can't.
- **Page capture** (optional, asked when you turn on Verbose logging): the MHTML copy in a debug bundle.

## Troubleshooting

**"That token isn't valid any more."** Personal tokens stop working when they're deleted, when your account is suspended, or when an owner turns off **AI access** for the organization (or for viewers). Viewers can't capture.

**A picture or font is missing.** The extension copies every file the page uses, signed in as you. A file it couldn't copy (for example, an expired link) is counted in the "couldn't be copied" message on the bar. Capture the screen again once it loads.

**A frame is an empty box.** Frames are captured by asking each one for its own copy. A frame that doesn't answer within a few seconds (it was still loading, or the page blocks extensions in it) stays empty. Wait for it to load and capture again.

**Fonts or images the app made itself are missing.** These are kept by the page helpers. Check that **Disable page patches** is off (and the font and blob helpers are on), reload the app's page, and capture again. Helpers can't see what a page did before they were added, so a page that was already open when you started may need a reload.

**The app stops working, or won't sign in, while you capture.** Turn on **Allow service workers**, then try **Disable page patches**. Sign-in in a popup window: try **Popup window compatibility**.

**Something looks different from the app.** Turn on **Verbose logging**, capture the screen again and send the debug bundle, with the capture's address and a description, to your Carmia administrator. Apps that draw everything on a canvas capture as a picture.
