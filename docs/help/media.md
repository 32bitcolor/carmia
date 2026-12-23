---
title: Images, video, audio and files
summary: Uploading, the image library (folders, labels, freshness), free stock images, alt text and focal points, captions and transcripts, attachments.
section: Lessons and blocks
order: 2
---

## Images

In an image field you can **Upload** (or drop or paste a file; you can also drag image, video and audio files straight onto the lesson, see [the editor basics](/help/editor-basics)), pick from **Free images**, choose from your **Library** (below), or paste a URL.

- Uploads (JPEG, PNG, WebP, GIF, AVIF) are converted to WebP and sized for the web automatically (2400 pixels on the long side at most), with hidden metadata such as camera location removed.
- To keep a file exactly as it is, for example a screenshot or diagram that must stay pixel-sharp, tick **Keep the original file** under the image's upload buttons (or **Keep original** in the image library) before uploading. The choice is remembered on your browser. Original files keep any hidden metadata, and SVG files are always converted.
- **Free images** searches openly licensed photos (CC0, public domain, CC BY and CC BY-SA). The picture is copied into Carmia and its credit filled in for you; keep the credit where the license asks for it.
- Click the preview to set the **focal point**: the part that stays in view when the image is cropped on small screens.
- Image blocks show the **whole picture at its own proportions**, like Rise, which suits screenshots and diagrams. To make photos line up in a uniform frame, set the block's **Shape** to 16:9, 4:3, 1:1 or 21:9; the picture is then cropped around its focal point. Banners and backgrounds are always cropped.
- **Alt text** describes the image for people who can't see it. Say what matters in context ("A manager listening, arms uncrossed"), not "image of". Tick **Decorative** only when the image adds nothing to the meaning.


## The image library

**Images** in the sidebar holds every picture in Carmia: uploads, pictures saved from [captured screens](/help/web-captures), and images from imported courses. Everyone can browse it; editors and owners organize it.

- **Folders** (left) can be nested. Select **New folder**, or **New subfolder** inside one; **Rename**, **Move** and **Delete** are above a folder's images. Deleting a folder never deletes images: they move up to its parent. Drag images onto a folder to file them.
- **Upload** puts images straight into the folder you're viewing (you can also drop files onto the page).
- **Labels** tag images across folders ("admin portal", "onboarding"). Select images and use **Label** to add or remove one; select a label on the left to filter by it.
- **Search** looks in names, alt text, labels, and the captured screens pictures were saved from. Filter by type, when it was added, freshness and whether courses use it, and sort by newest, oldest, stalest, name or size. Filters live in the address, so you can bookmark or share a view. Switch between **grid** and **list**.
- **Stale** images haven't been updated in a while: pictures saved from captured screens count from when the screen was last compared with the app, other images from when they were uploaded. The limit (90 days by default) is set by owners in **Admin → Settings → Image library**. **Not used in courses** lists images no course uses.
- Select an image for its **details**: rename it, give it **alt text** (used when someone picks it from the library in a course), labels and a folder, see when it was added and by whom, when it was last checked, where it's used, and the captured screen it came from.
- **Archive** hides images from the library without breaking courses that use them (find them under **Archived**, and **Restore** them). **Delete unused** removes only images no course uses.

In a course, **Library** in an image field opens the library with the same search, folders and labels, and fills in the image's saved alt text.

AI assistants can do the same: `list_images` (with folder, label, stale, used and age filters), `list_image_folders` and `organize_images` (folders, labels, alt text, archive).

To add arrows, callouts, step numbers or a crop to an image, open it and choose **Edit image**. See [Edit an image](/help/image-editor).

## Video

The video block plays either an uploaded file (MP4 or WebM, up to 1 GB; files over 95 MB are sent in parts) or a YouTube or Vimeo link (privacy-enhanced embed).

- Add **captions** (WebVTT `.vtt` files) for uploaded videos. You can add several languages.
- Add a **transcript**: it appears in an expandable section and in PDF exports, and helps everyone who can't play sound.
- Give the video a **title**: screen readers announce it.

## Audio

Upload MP3, M4A, OGG or WAV (up to 300 MB; files over 95 MB are sent in parts). Always add a transcript.

AI assistants can bring in audio, video, captions and downloadable files from a public link with `upload_media_from_url`, and pictures with `upload_image_from_url`.

## Files to download

The **Attachment** block offers a file (PDF, Word, Excel, PowerPoint, CSV, text or ZIP, up to 60 MB). Files are always downloaded, never opened inside the course.

## Embeds

The **Embed** block shows any `https://` page (a form, a map, a slide deck) in a sandboxed frame. Give it a title for screen readers. Some sites refuse to be embedded; if the frame stays blank, use a **Button** that opens the page instead. Turn off **Border** for content that draws its own edge.

## Storyline content

The **Storyline** block runs an interaction you built in Articulate Storyline inside the lesson, so you don't have to rebuild it.

1. In Storyline, publish for **Web** or **LMS** and zip the output folder. Publish for **LMS** (SCORM 1.2 or 2004) if the block should decide the course result (see below).
2. Add a Storyline block, open its settings and choose **Upload**. The zip can be up to 95 MB. Carmia unpacks it and finds the page that starts it (`index_lms.html` for an LMS publish, `story.html` for a web publish, or the page named in `imsmanifest.xml`).
3. Give it a title so screen readers can announce it.

Things to know:

- **It runs sandboxed.** Storyline content is someone else's JavaScript, so it can't read your cookies or reach Carmia. Content that stores its own progress in the browser may not remember it between visits.
- **Completion.** Learners finish the block by reaching the end of the lesson as usual, or when the Storyline content reports that it's complete.
- **Track the course by a Storyline block** (like Rise's *Track using a Storyline block*). In **Export → LMS package…**, set **Learners finish by** to *A Storyline block* and pick the block. The course is then complete when that content completes, and its pass or fail and score go to your LMS. For this:
  - Publish from Storyline for **LMS** (SCORM 1.2 or 2004), with tracking set to a completion trigger or a results slide.
  - Upload that zip. A web publish never reports a result. If you uploaded an LMS publish before December 2026, upload it again so the block opens on `index_lms.html`.
  - Carmia gives the content a SCORM connection of its own inside the sandbox and passes its result to the course. A pass or completion is kept even if the learner replays it and does worse. Storyline's own resume data isn't kept, so the content starts fresh on each visit.
- **Exports.** Web, SCORM, xAPI and cmi5 packages include the Storyline files and open from the same folder. Hosted on a plain web server, content that loads its own files with `fetch` or XHR may need that server to allow cross-origin requests.
- **Printing and PDF.** The PDF shows a note that the activity is online.
- **AI assistants** can add the block, but you upload the zip yourself in the editor.

## Code

- **Code snippet** shows code with syntax highlighting and a copy button.
- **Code block** runs your own HTML, CSS and JavaScript in a sandbox, for custom activities. Call `window.parent.postMessage({ type: "complete" }, "*")` when the learner finishes to mark it complete.
- **Math** renders LaTeX as accessible MathML.
