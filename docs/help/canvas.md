---
title: Custom canvas
summary: Place and layer anything, then make it interactive with states, triggers, variables and an entrance timeline.
section: Lessons and blocks
order: 4
---

A **Custom canvas** block is for the interactions no ready-made block covers: a diagram learners explore by clicking, a scene with things to find, an infographic that builds itself, or a small game with a score. If a ready-made block does the job (tabs, a labeled graphic, a scenario), use that instead: it's quicker to build and already tested with keyboards and screen readers.

## Canvas layouts

Choosing **Add block → Custom canvas** opens the layout gallery: 86 layouts to start from, each shown as a live preview in your course's theme. They cover every kind of template in Rise's custom-block gallery, in the same thirteen categories. Audio guide and presenter video layouts use the sample clips that come with Carmia: swap in your own recording. Filter them by category:

| Category | Layouts |
| --- | --- |
| Introduction | Title on a photo, Split title, Title card, Chapter opener, Difficulty level, Key words, Table of contents, Text and image |
| Core concept | Big number, Definition, Three ideas, Key takeaway, Three numbers, Tip |
| Comparison | Do and don't, Before and after, Pros and cons, Three options, Cause and effect, Myth and fact |
| Diagram | Three steps, Hub and spokes, Timeline, Cycle, Overlap, Funnel, Milestones, Pyramid, Four-step grid, Steps down the page, Stepped path, Quadrant chart |
| Conversation | Conversation, Chat feedback, Dialogue, Questions and answers, Question wall, Reviews |
| Prompt | Prompt and reveal, Myth or fact, Reflect, What would you do?, Instead of… try…, Multimedia exercise, Personal commitment, Progress check-in, Team application |
| Interactive | Step by step, Explore a photo, Flip cards, Tabs, Interactive milestones, Listen and reflect, Quote markers, Read and reflect, Watch and reflect |
| Testimonial | Testimonial, Big quote, Three voices, Bios, Quotation cards, Photo and quote |
| Persona | Persona with audio, Persona |
| Organization | Leadership grid, Mission, Mission and vision |
| Mixed media | Video with notes, Bio, Screen recording, Human responses |
| Audio guide | Coach check-in, Guided progress check, Key takeaways (audio), Reflection (audio), Simple voice note, Story time |
| Presenter video | Course introduction (video), Video dialogue, Video quotes, Video with infographic, Video on a laptop, Video on a screen, Video situation, Course overview (video), Video step guide |

Pick **Blank canvas** to start from nothing. Each layout is an ordinary canvas: change the words and pictures, move things, and keep or rewrite its triggers. The gallery is also under **Add block → Templates → Browse canvas layouts**.

## The canvas editor

Select a canvas block and choose **Open canvas editor** in its settings.

![The canvas editor: layers on the left, the canvas in the middle, and the selected element's settings on the right.](/help/canvas-editor.png "The canvas editor")

- **Add** text, images, shapes, buttons and icons from the toolbar.
- **Drag** an element to move it, and drag a corner or edge handle to resize it. Elements snap to the grid; hold **Alt** to place them freely, or turn **Snap to grid** off.
- With an element selected, the **arrow keys** nudge it (**Shift** for a grid step), **Alt + arrows** resize it, **[** and **]** change its layer, and **Delete** removes it. **Position and size** in the side panel take exact numbers.
- **Layers** lists everything, top layer first. The eye button sets whether an element **starts hidden**, and the arrows move it forward or back. Elements that start hidden are shown faded in the editor.
- **Reading order**, the tab next to **Layers**, sets the order screen readers read the canvas and the **Tab** key moves through it (below).
- **Preview** runs the real canvas, so you can click through it; **Restart** plays it again from the beginning.
- The header lists **problems**: triggers pointing at elements that no longer exist, clickable elements with no label, hidden elements that nothing ever shows, and text sitting on a picture with no background.

## Elements

- **Text**, **Shape** and **Button** have text, a size and alignment. A shape is a box, pill or circle, or one of 14 drawn outlines: triangle, diamond, chevron, octagon, hexagon, star, burst, cloud, bookmark, plus, parallelogram, speech bubble, shield and arrow. Drawn outlines take the element's surface as their fill and its **Outline** as an accent border.
- A shape with no text can have a **Gradient**: two colors and an angle. Use it as a backdrop, and put text on shapes with a surface above it (a gradient's contrast with text can't be guaranteed, so a shape with text uses its surface instead).
- **Line** draws a line or arrow across its box: horizontal, vertical or diagonal; solid, dashed or dotted; a weight; a theme color (text, accent or muted, so it always stands out); and an end style at each end (none, arrow, dot, bar or diamond). Lines are decorative unless you give one a **Label**.
- **Audio** and **Video** put a player on the canvas: upload the file, and for video a WebVTT **Captions** file (**Check** warns when a video has none). Either can have a **transcript**, shown under the canvas for learners to open, and can stop learners skipping ahead.
- Colors come from your theme's **surfaces** (Raised, Brand, Inverse and so on), never free colors, so text on them always meets contrast rules. Text with no surface placed over a picture can't be checked: give it a surface.
- Give every **image** alt text (or mark it decorative), and give **icons** that mean something, and any clickable element without text, a **Label**.

## States

Each element can look different when it's hovered or focused, **selected** or **visited**. Under **States**, change only what should differ (a surface, an outline, a shadow, opacity, size, rotation, or even its text or picture); the rest keeps the normal look. **Visited** applies after the first click; **selected** is set by triggers.

## Triggers

A trigger says *when* and *what happens*. Find them on the **Triggers** tab, or add one for the selected element with **Add a click trigger**.

- **When:** a click (also Enter or Space), a hover (also keyboard focus), the canvas coming into view, a number of seconds after that, or variables reaching a value.
- **What happens:** show, hide or toggle an element; set its state; set or change a variable; go to a lesson or the next lesson; open a web page; mark the block complete; or replay the entrances.
- **Conditions** limit a trigger to when variables have certain values. They're checked at the moment the trigger fires, so two click triggers with opposite conditions work as "if … otherwise …" (a toggle that counts up and back down, for example).

## Variables

Variables are numbers your triggers change and test, such as a score, how many things the learner has found, or 0/1 for yes/no. Add them on the **Canvas** tab. Write `{{Score}}` in any text to show the current value. A trigger that runs **when** variables reach a value fires once, at the moment they get there: "when Found = 3, show the summary and complete the block".

## The timeline

Under **Entrance**, choose how an element appears (fade, rise, slide, scale, blur) and when: seconds after the canvas comes into view. Learners who prefer reduced motion see everything straight away, without movement.

## Reading order

Layers decide what sits on top of what. The **reading order** decides what screen readers read first and where **Tab** goes next. By default it's the visual order: top to bottom, then left to right. When that isn't the order the canvas makes sense in (a caption that sits above its picture, a sidebar that should be read last, steps laid out in a zigzag), set it yourself:

1. In the canvas editor, open the **Reading order** tab next to **Layers**. The list is numbered, first read first, and the same numbers appear on the canvas while the tab is open.
2. Drag a row to a new place, or use its **Move earlier** and **Move later** arrows. With the keyboard, select a row and press **Alt + Up** or **Alt + Down**; the new position is announced.
3. **Reset to visual order** goes back to top to bottom, left to right.

![The canvas editor's Reading order tab: a numbered list of the elements, first read first, with the same numbers on the canvas.](/help/canvas-reading-order.png "Reading order")

How the canvas looks doesn't change: elements keep their positions and layers. Things to know:

- **New elements** go to the end of a custom order. The panel marks them **New** and offers to keep them last, and **Check** lists them until you place them. A duplicate is read right after the original. Deleting an element takes it out of the order.
- **Decorative elements** aren't in the list, because screen readers skip them: lines and icons without a label, images marked decorative, and shapes or text boxes with no text. Give one a label or text and it joins the list.
- Elements that **start hidden** are in the list where they'll be read once a trigger shows them.
- On phones without a phone layout, **Stack** lists the elements in reading order, so a custom order also sets the stacking order. A new phone layout also starts in reading order. Print and PDF follow it too.
- AI assistants set it with `update_canvas` and `reading_order`: a list of element ids, or `visual` to reset it. The tool also returns the current order.

## Completion and small screens

- The block counts as complete when a trigger says **complete**. With no such trigger it's complete once every clickable element has been clicked, or, with nothing to click, as soon as it's seen. A **Continue** block can wait for it.
- On phones, **Stack** (the default) lists the elements in reading order at normal text sizes. Decorative lines are left out and drawn outlines become plain boxes, because their positions no longer mean anything. **Scale** shrinks the whole canvas instead: use it only for diagrams that make no sense stacked. For full control, give the canvas a phone layout (below).

## Tablet and phone layouts

A canvas can have its own layout for tablets (screens 560 to 1024 pixels wide) and phones (canvases under 560 pixels wide). In each, every element can have its own position and size, or be hidden, and the canvas can have its own shape.

1. In the canvas editor, choose **Tablet** or **Phone** at the top. Without a layout of its own, you see what learners get there today: tablets show the desktop layout, and phones stack or scale.
2. Choose **Make a phone layout** (or **Make a tablet layout**). A phone layout starts as a single column in reading order, sized for phone text, with decorative lines hidden; elements that a trigger reveals share one space below the rest. A tablet layout starts from the desktop one.
3. Move and resize elements as usual. Changes apply only to that device. The stage is drawn at 390 pixels wide for phones and 768 for tablets.
4. With an element selected, tick **Hide on phones** (or tablets) to leave it out there, or choose **Reset to the desktop position**.
5. Change the layout's **Shape** above the canvas, or **Remove the phone layout** to go back to stacking or scaling.

Text is larger on tablets and phones than the same canvas on a desktop, so it stays readable. **Preview** plays the layout for the device you've chosen, and **Check** warns about elements that stick out of the canvas in any layout. Triggers, states and the timeline are shared by every layout.
- In print and PDF, every element is listed in reading order (yours, if you set one), including the ones learners reveal.

## Tips

- Screen readers read the canvas top to bottom, left to right unless you set a **reading order**, so lay it out in that order or set one.
- When something appears, it's announced to screen-reader users: keep revealed text short and self-contained.
- AI assistants can build and edit canvases too, with the `update_canvas` tool.
