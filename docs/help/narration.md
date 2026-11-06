---
title: Audio narration
summary: Add a narrated audio track to any block, by uploading, recording or creating it with an AI voice, with a transcript for everyone who can't listen.
section: Building courses
order: 13.5
---

Any block can have **narration**: a slim audio player above or below the block, with playback speed and a transcript. Panels in an accordion or tabs, steps in a process or timeline, and markers on a labeled graphic can each have their own.

![A text block with a narration player above it and its transcript open.](/help/narration.png "Narration on a block")

## Add narration to a block

1. Select the block. In **Block settings**, scroll to **Narration**.
2. Choose how to make it:
   - **Upload**: an MP3, M4A, OGG, WAV or WebM file.
   - **Record**: record with your microphone (your browser asks for permission the first time). Listen back, then **Use recording**, or **Record again**.
   - **AI voice**: edit the script (it starts as the block's text), pick a voice and select **Create narration**. The script becomes the transcript. AI voices appear when your organisation's server has a text-to-speech service connected (see [Self-hosting](/help/self-hosting)).
3. Choose **Player above** or **Player below** the content.
4. Write the **Transcript**. Learners open it from the player.

Select **Replace…** to swap the audio, or **Remove** to take it off.

## Transcripts

Learners who are deaf or hard of hearing, or who can't play sound right now, read the transcript instead (WCAG 1.2.1). **Check** warns about narration without one.

## For learners

- Only one narration plays at a time: starting another pauses the first.
- The player works with the keyboard and screen readers, and its speed button cycles 1×, 1.25×, 1.5×, 2× and 0.75×.

## From Rise

Imported Rise courses keep their block audio, where the player was, and its transcripts. Audio on individual accordion, tab, process and labeled-graphic items stays on those items. See [Importing](/help/importing).

## AI assistants

Assistants can add narration with `update_block` (an uploaded file) or `narrate_block` (an AI voice, when the server has one).
