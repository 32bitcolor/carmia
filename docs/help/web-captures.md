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

The bar is never part of a capture. Moving between pages keeps the session going.

### Start from Carmia

You can also start from Carmia instead of the extension's icon. Open a collection, select **Capture more**, check the app's address and select **Start capturing**. The app opens in the same tab with the capture bar, and **Finish** brings you back to the collection.

This is also how an AI assistant that can use your Chrome (such as Claude in Chrome) captures for you. Ask it to capture a task in your app: it opens the start page, starts the capture, and clicks through while you watch. The capture bar stays on screen the whole time, and you can select **Finish** yourself at any point.

Only Carmia's own start page can start a capture, and only with a real click. Other websites, and scripts on any page, can't start one.

## What's captured, and what isn't

Captured:
- the page as you see it, including styles and fonts;
- open menus and dialogs, and text you've typed;
- checked boxes and chosen options;
- scroll positions, and content inside web components and same-site frames.

Changed on the way in:
- Charts drawn on a canvas, and the current frame of a video, become pictures.

Left out:
- scripts and anything that would run;
- **passwords** (always emptied);
- frames from other sites (shown as empty boxes).

Use a **demo or training account** where you can. A capture holds everything on the screen: hiding or blurring something later doesn't remove it.

## Your captures

**Captures** in the sidebar lists your collections. Open one to see its screens in order, and open a screen to look at it full size. The outlined element is what you clicked next. Hover works, but nothing in a capture navigates or submits.

Your AI assistant can work with captures too, through **AI connections**: list your collections, look at any screen, read the steps ("step 3: click the **Add user** button"), search every screen's words, and rename or reorder screens. It can't take captures; you do that in Chrome.

Editing captures (changing text, replacing images, removing what shouldn't be there) and turning them into guided simulations in a course are coming next.

## Troubleshooting

**"That token isn't valid any more."** Personal tokens stop working when they're deleted, when your account is suspended, or when an owner turns off **AI access** for the organization (or for viewers). Viewers can't capture.

**A picture or font is missing.** The extension copies every file the page uses, signed in as you. A file it couldn't copy (for example, an expired link) is counted in the "couldn't be copied" message on the bar. Capture the screen again once it loads.

**Something looks different from the app.** Send the capture's address and a description to your Carmia administrator. Apps that draw everything on a canvas capture as a picture.
