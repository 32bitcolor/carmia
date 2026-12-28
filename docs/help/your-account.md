---
title: Your account
summary: Profile, password, signed-in browsers, editor preferences and downloading your data.
section: Accounts and administration
order: 1
---

Select your name at the bottom of the sidebar, then **Account settings**, to get to **Your account**. The same menu has **Sign out**.

![Your account: profile, password and sign-in, preferences, and your data.](/help/account.png "Your account")

## Profile

Change your **name** (shown to co-editors, on comments and in the audit log) and your **email**, which you sign in with. Changing your email asks for your current password.

## Password and sign-in

- **Change password**: it must be at least the length your organization sets (10 characters by default). Changing it signs you out of every other browser.
- If an owner reset your password, you'll be asked to choose a new one the first time you sign in.
- **Signed-in browsers** lists everywhere you're signed in, with when it was last active. **Sign out** any you don't recognize, or **Sign out everywhere else**.
- **Two-factor sign-in** adds a passkey or a code from an app after your password. [How to set it up](/help/two-factor).
- After too many wrong passwords, sign-in for that email locks for 15 minutes. An owner can reset your password if you're stuck.

### Forgot your password?

Choose **Forgot password?** on the sign-in page and enter your email. If it belongs to an account, you'll get a link to choose a new password. The page looks the same either way, so it never reveals who has an account.

- The link works **once, for an hour**. You can ask for up to 3 links an hour.
- Choosing a new password signs you out of every other browser, and lifts a sign-in lock. It doesn't turn off two-factor sign-in.
- This needs email set up on your Carmia (`SMTP_URL`). Without it, the page tells you to ask an owner, who can reset your password in **Admin → Members**.

## Preferences

- **Animations in the editor**: follow your device's reduced-motion setting, or always reduce motion.
- **Open block settings when I select a block**: turn off if you prefer a wider canvas; open settings from the block toolbar instead.
- **Show keyboard shortcut hints** under the lesson.

## Light or dark

The **Dark mode** switch near the bottom of the sidebar changes how Carmia looks for you. Until you use it, Carmia follows your device's setting. Your choice is remembered in this browser and also covers the course editor.

It doesn't change your courses: the canvas and the preview keep the course's own theme. Whether learners can switch a course to dark is up to the course.

## Notifications

Everything that concerns you appears under **Notifications** in the sidebar. Here you choose which kinds are also emailed to you: images to review after a screen update, screens to recapture, server recaptures, review comments on your courses, and courses shared with you. Email works once an organization owner has [turned it on](/help/admin-settings#notifications).

## Your data

**Download my data** gives you a JSON file with your profile, sessions, AI tokens (names and dates, never the secrets), the courses you own, your uploads and comments, and your activity. Course content itself is exported from each course (**Export → Course file**).

## AI connections

Your AI assistants and personal tokens are on the **AI connections** page. See [Build courses with AI assistants](/help/ai-assistants).
