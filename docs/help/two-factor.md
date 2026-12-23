---
title: Two-factor sign-in
summary: Add a passkey or an authenticator app to your password, save recovery codes, and (for owners) require it for everyone.
section: Accounts and administration
order: 2
---

With **two-factor sign-in**, your password alone isn't enough to get in. After it, you confirm it's you with a **passkey** or a **code from an app**. Someone who learns your password still can't sign in.

It's optional unless your organization requires it. If you sign in with single sign-on, your identity provider handles this instead.

## Turn it on

Go to **Your account → Password and sign-in → Two-factor sign-in** and choose one, or set up both:

### A passkey or security key

The quickest way, and the safest: a fake sign-in page can't steal it.

1. Choose **Add a passkey** and enter your password.
2. Give it a name you'll recognize, such as "Work laptop", then choose **Create passkey**.
3. Your browser asks where to save it: this device (with your fingerprint, face or screen lock), your password manager, your phone or a security key.

Add one for each device you use. Passkeys saved in iCloud Keychain, Google Password Manager or another password manager usually reach your other devices by themselves.

Passkeys work where your Carmia has an `https://` address with a name. On a server you reach by its IP address, use an authenticator app.

### An authenticator app

1. Choose **Set up an app** and enter your password.
2. Scan the QR code with an app such as Google Authenticator, Microsoft Authenticator, Authy, 1Password or Apple Passwords. On the phone itself, choose **Open it in your authenticator app**. You can also type in the key.
3. Enter the 6-digit code the app shows.

Some apps choose a picture for the entry themselves, and may pick the wrong one. That doesn't affect the codes, and most let you change it.

### Save your recovery codes

You get **ten recovery codes** the first time. Each signs you in once if you can't use your passkey or app. Copy, download or print them, and keep them somewhere other than your phone. They're shown only once.

Turning two-factor on signs you out of your other browsers.

## Signing in

Enter your email and password, then use your passkey or enter the code from your app. **Use a recovery code** is there if you have neither. You have 10 minutes, and five tries before you need to enter your password again.

After ten wrong app codes in 15 minutes, app codes stop working for a while. Passkeys and recovery codes still work.

If you get an email saying someone couldn't finish signing in as you, and it wasn't you, someone knows your password. Change it.

## Change or remove it

The same page lists your passkeys, your app and how many recovery codes are left. You can rename or remove a passkey, change your app, make new recovery codes (the old ones stop working), or turn two-factor off. Each change asks for your password and your second step, and Carmia emails you about it when your server can send email.

If your organization requires two-factor sign-in, you can swap one way for another but not turn it off.

## Lost your phone or passkey?

1. Use one of your **recovery codes**. Then remove the lost passkey or app, and set up a new one.
2. No codes left? Ask an owner of your organization to **reset your two-factor sign-in**. You then sign in with your password and set it up again.
3. You're the only owner? Whoever runs the server can run `sudo carmia reset-two-factor you@example.com`.

Resetting your password doesn't turn two-factor off.

## For owners

### Require it

In **Admin → Settings → Sign-in and sessions**, set **Require two-factor sign-in** to **Owners** or **Everyone**. You need it on your own account first.

- It applies at people's next click, not just at the next sign-in. Anyone without it sees a set-up page, and nothing else opens until they finish.
- Their AI assistants and Carmia Capture stop working until then, with a message saying why. They don't need to reconnect afterward.
- It covers people who sign in with a password. Single sign-on uses your provider's rules, so require it there too.

The setting shows how many people don't have it yet. In **Admin → Members**, choose **Without two-factor** to see who.

### Reset it for someone

In **Admin → Members**, open the person's menu and choose **Reset two-factor**. It removes their passkeys, app and recovery codes, signs them out and emails them. Until they set it up again, only their password protects the account, so make sure it's really them asking.

For someone who also belongs to another organization on the same Carmia, only they can change their account.

The audit log records when two-factor is turned on, changed, reset or turned off, and every failed second step.
