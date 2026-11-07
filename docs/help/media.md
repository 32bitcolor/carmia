---
title: Images, video, audio and files
summary: Uploading, free stock images, alt text and focal points, captions and transcripts, attachments.
section: Building courses
order: 11
---

## Images

In an image field you can **Upload** (or drop or paste a file), pick from **Free images**, or paste a URL.

- Uploads (JPEG, PNG, WebP, GIF, AVIF) are converted to WebP and sized for the web automatically.
- **Free images** searches openly licensed photos (CC0, public domain, CC BY and CC BY-SA). The picture is copied into CourseForge and its credit filled in for you; keep the credit where the licence asks for it.
- Click the preview to set the **focal point**: the part that stays in view when the image is cropped on small screens.
- Image blocks show the **whole picture at its own proportions**, like Rise, which suits screenshots and diagrams. To make photos line up in a uniform frame, set the block's **Shape** to 16:9, 4:3, 1:1 or 21:9; the picture is then cropped around its focal point. Banners and backgrounds are always cropped.
- **Alt text** describes the image for people who can't see it. Say what matters in context ("A manager listening, arms uncrossed"), not "image of". Tick **Decorative** only when the image adds nothing to the meaning.

## Video

The video block plays either an uploaded file (MP4 or WebM, up to 95 MB) or a YouTube or Vimeo link (privacy-enhanced embed).

- Add **captions** (WebVTT `.vtt` files) for uploaded videos. You can add several languages.
- Add a **transcript**: it appears in an expandable section and in PDF exports, and helps everyone who can't play sound.
- Give the video a **title**: screen readers announce it.

## Audio

Upload MP3, M4A, OGG or WAV. Always add a transcript.

## Files to download

The **Attachment** block offers a file (PDF, Word, Excel, PowerPoint, CSV, text or ZIP, up to 60 MB). Files are always downloaded, never opened inside the course.

## Embeds

The **Embed** block shows any `https://` page (a form, a map, a slide deck) in a sandboxed frame. Give it a title for screen readers. Some sites refuse to be embedded; if the frame stays blank, use a **Button** that opens the page instead.

## Code

- **Code snippet** shows code with syntax highlighting and a copy button.
- **Code block** runs your own HTML, CSS and JavaScript in a sandbox, for custom activities. Call `window.parent.postMessage({ type: "complete" }, "*")` when the learner finishes to mark it complete.
- **Math** renders LaTeX as accessible MathML.
