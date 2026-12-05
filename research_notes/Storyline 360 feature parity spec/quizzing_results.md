# Storyline 360: Questions, Quizzes, Results and Scoring (parity spec notes, as of 2026-11-25)

> **Read this first: how far you can trust these notes.**
> - **The official docs could not be read.** Every Articulate support page (`articulatesupport.com/article/...`, and `articulate.com/support/...`, which now 301-redirects to it) is a JavaScript-rendered Salesforce Experience Cloud page. WebFetch got back only the navigation shell ("No articles found"). A request for a pre-rendered copy was blocked by the session's permission classifier, so I did not pursue it. The Chrome browser extension was not connected, and community.articulate.com was excluded by the brief.
> - **The dated release-note items are the strongest material here.** They come from a GitHub issue that copies Storyline 360's official Version History word for word: [elearningplugins/storyline-on-mac#27](https://github.com/elearningplugins/storyline-on-mac/issues/27) and its comments, read through the GitHub API. It covers builds 3.57 (Oct 2021) to 3.127 (Sep 29, 2026). It is a secondary copy of a primary source.
> - **Anything marked UNVERIFIED comes from my prior knowledge of Storyline 360**, not from a source fetched this session. Before building, check it in a real Storyline 360 install or in published output (see the last Gaps section).

---

## 1. Question types (graded, survey, freeform) and Form View vs Slide View

### Takeaway
Storyline 360 has 20 form-based question types (11 graded and 9 survey) and 6 freeform types. Freeform types turn ordinary slide objects into a question. A built-in accessible Likert scale question shipped on Feb 17, 2026 (build 3.111). AI Assistant can generate quiz questions; it gained more question types in build 3.127 (Sep 29, 2026).

### Cited Findings
- There are 11 graded and 9 ungraded survey form-based question types, plus 6 freeform types. — [Articulate support search snippet, "Storyline: Question Types"](https://articulate.com/support/article/Storyline-Question-Types) (as summarized by search; the page body itself could not be fetched)
- The graded list includes True/False, Multiple Choice, Fill-in-the-Blank, Matching, Sequence, Numeric and Hotspot. — [Articulate "Storyline: Question Types" via search](https://articulate.com/support/article/Storyline-Question-Types)
- The 9 survey types are Likert Scale, Pick One, Pick Many, Which Word, Short Answer, Essay, Ranking Drag-and-Drop, Ranking Drop-down and How Many. Survey questions "have no right or wrong answer, so they aren't scored". — [Articulate "Storyline: Question Types" via search](https://articulate.com/support/article/Storyline-Question-Types)
- The 6 freeform types are Drag and Drop, Pick One, Pick Many, Text Entry, Hotspot and Shortcut Key. They turn normal slide objects (pictures, shapes, characters, text boxes, markers) into interactions. — [Articulate "Storyline: Question Types" via search](https://articulate.com/support/article/Storyline-Question-Types); [User guide "Adding Freeform Questions"](https://community.articulate.com/kb/user-guides/storyline-360-adding-freeform-questions/1126765) (title only)
- You add a graded or survey slide in either Slide View or Form View: right-click in the Scenes panel, then **New Slide > Graded Question / Survey Question**. — [User guide "Adding Form-Based Questions"](https://community.articulate.com/kb/user-guides/storyline-360-adding-form-based-questions/1116717) (snippet via search)
- Freeform questions can be graded or ungraded. — [Michelle Johnson E-Learning](https://www.michellejelearning.com/blog/5-smart-quizzing-amp-assessment-in-storyline-360)
- **Feb 17, 2026, build 3.111:** "Deliver accessible surveys with a built-in Likert scale question that supports screen readers and keyboard navigation." — [Version History via storyline-on-mac#27](https://github.com/elearningplugins/storyline-on-mac/issues/27); also [Articulate Q1 2026 feature release blog, Apr 23 2026](https://www.articulate.com/blog/articulate-feature-release-whats-new-in-q1-2026/) ("Build fully accessible Likert survey questions in Storyline with full keyboard and screen reader support"); [Accessibility Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan/) dates it February 2026 (via search snippet)
- **Apr 29, 2025, 3.99 (fix):** "Likert scale label text disappeared when text styles were applied." This confirms the form-based Likert existed before 3.111. — [storyline-on-mac#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Jun 18, 2024, 3.89:** "Table text and sequence drag-and-drop answers now support accessible text." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Apr 29, 2025, 3.99:** "Guide learners toward focused responses by defining character limits on text-entry fields." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Nov 7, 2023, 3.81:** the old autofit options for text-entry fields were replaced "with a simple check box" for wrapping text. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Jun 23, 2026, 3.120 (fix):** "Drop-down question choices didn't display a scrollbar when the list couldn't fit all choices." This shows drop-downs must scroll when they hold long lists. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Aug 23, 2022, 3.67 (fix):** "numbers were missing from sequence and ranking drag-and-drop questions". This implies sequence and ranking drag-and-drop items show order numbers. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Apr 18, 2023, 3.75 (fix):** "A numeric-entry field displayed 'NaN' when a trigger adjusted its default value." This means numeric-entry fields have a default value that triggers can change. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Sep 2026:** keyboard users, including NVDA users, can now toggle off a selected choice in published freeform Pick One and Pick Many questions. — search summary of the [#27 test plan](https://github.com/elearningplugins/storyline-on-mac/issues/27) (exact entry not re-read)
- **Mar 17, 2026, 3.113 (fix):** in pick-one and pick-many interactions, screen readers announced the SVG checkboxes as checked before any selection. This shows the published output uses SVG checkbox and radio graphics. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Aug 19, 2025, 3.103:** "Screen readers provide richer context for multiple choice and drop-down questions." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Sep 23, 2025, 3.104:** "Checkmarks on correct responses now provide text alternatives to conform with WCAG 1.1.1." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **May 27, 2026, 3.118 (fix):** "Hotspot questions didn't respond to taps or show the right feedback on Android devices." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Jun 20, 2023, 3.77 (fix):** "Custom submit buttons in hotspot questions didn't work." Custom submit buttons are therefore supported. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Jul 23, 2024, 3.90 (fix):** "Disabled states didn't work in drag-and-drop interactions." Drag items honour object states. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Questions can be imported from Excel. The test plan refers to a "QuizzingResults practice file". — [#27 item 7.14](https://github.com/elearningplugins/storyline-on-mac/issues/27)

### Inferences
- A clone needs 20 form-based templates plus a freeform conversion system. The freeform system needs 6 types and one generic "object → question" binding model.
- Since 3.111 there may be two Likert variants: the legacy form-based Likert and the new built-in accessible Likert. Whether the old one was replaced or kept alongside is unconfirmed.
- UNVERIFIED (prior knowledge): how each type behaves.
  - **True/False:** 2 choices.
  - **Multiple Choice:** one correct answer, radio buttons, up to 10 choices.
  - **Multiple Response:** several correct answers, checkboxes; all correct choices must be selected.
  - **Fill-in-the-Blank:** a text field matched against a list of acceptable answers, case-insensitive by default.
  - **Word Bank:** drag a word into a blank.
  - **Matching Drag-and-Drop / Matching Drop-down:** pairs of choice and match, up to about 10 pairs.
  - **Sequence Drag-and-Drop / Sequence Drop-down:** put items in order.
  - **Numeric:** conditions are "Equal to", "Between", "Greater than", "Greater than or equal to", "Less than", "Less than or equal to" and "Not equal to"; there can be several acceptable conditions.
  - **Hotspot:** rectangle, oval or freeform hotspot regions on an image; graded.
  - **Freeform Drag and Drop:** drag items matched to drop targets. Options include "Snap dropped items to drop target" (centre / tile / stack), "Return item to start point if dropped outside a drop target", "Allow only one item in each drop target" (or a configurable limit), "Delay item drop states until interaction is submitted", "Reveal drag items one at a time" and "Shuffle drag items". There are Drag Over and Drop Correct / Drop Incorrect states.
  - **Shortcut Key:** a keystroke combination counts as correct.
  - **Text Entry:** an acceptable-answers list bound to a text-entry field and its variable.
  - **Convert to Freeform:** a Form View button converts a form-based question to freeform. It cannot be reversed.
- UNVERIFIED: Form View is a table-like editor with question text, choices, correct flags, feedback text and points. Slide View is the free-layout stage, with the same question exposed as slide objects such as the answer group, submit control and feedback layers. Both edit the same underlying question.

### Gaps
- I could not confirm the exact maximum choices, pairs or items per type. The official "Question Types" page could not be fetched.
- I could not confirm the mechanics of "How Many" (a numeric entry per item, with or without a total) or "Which Word" (whether it is a survey word bank).
- I could not confirm whether the 3.111 Likert replaced the old form-based Likert or added a separate type, or what settings it has (number of scale points, labels, number of statements).
- No source showed any other new question type in 2025–2026. The only one found is the built-in accessible Likert.

---

## 2. Per-question settings (scoring, attempts, shuffle, feedback, points, submit, drag-and-drop)

### Takeaway
Graded questions come with built-in Correct and Incorrect feedback layers, plus a Try Again layer when more than one attempt is allowed. Each question carries a point value, and points (weighting) have been reported to the LMS since Dec 2022. Most per-setting names and defaults could not be verified against official pages this session.

### Cited Findings
- Graded questions have built-in feedback layers for correct and incorrect. A "try again" layer appears when learners get more than one attempt. Authors can edit these or build custom layers. — [Michelle Johnson E-Learning](https://www.michellejelearning.com/blog/5-smart-quizzing-amp-assessment-in-storyline-360)
- Each graded question can have a point value, and Storyline totals the score automatically. Scoring, feedback and branching can be set per response. — [Michelle Johnson E-Learning](https://www.michellejelearning.com/blog/5-smart-quizzing-amp-assessment-in-storyline-360)
- **Dec 13, 2022, 3.71:** "Storyline 360 courses now report the points assigned to each quiz question (i.e., the weighting value) to LMSs for cmi5, SCORM 2004, SCORM 1.2, and AICC content." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **May 24, 2022, 3.64:** "Use the question result variable to trigger different quiz review feedback based on how learners answer a question. The variable is set to true when they get it right and false when they get it wrong." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Aug 19, 2025, 3.103 (fix):** "Adding post-quiz review feedback after inserting a graded question could create multiple captions in the Review layer." Graded questions therefore have a **Review layer** that holds post-quiz review feedback. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Feedback masters:**
  - Default layer properties for feedback masters and layouts (3.69, Nov 7, 2022).
  - Apply a feedback master to several question slides at once (3.74, Apr 4, 2023).
  - Accessible question feedback layers that meet colour, contrast and focus guidelines by default (3.74).
  - New projects default to accessible feedback layers; "Modern and classic feedback styles are still available as options" (3.85, Feb 20, 2024).
  - Find where feedback masters are used (3.118, May 27, 2026).
  - Source: [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Nov 19, 2024, 3.94:** "Add text-to-speech narration, sound effects, or audio from the media library to your question feedback." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Aug 22, 2023, 3.79:** "Control how learners navigate submitted quiz questions by turning player navigation elements on or off." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Apr 14, 2026, 3.115:** "applying question-level settings across multiple slides with AI Chat." This shows question-level settings exist as a uniform set per slide. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Fixes that show runtime contracts:**
  - The continue button on feedback layers inherits state from the feedback master (3.71).
  - The correct feedback layer inherits font and colour from the master (3.74).
  - A graded pick-one submitted with no answer shows an "answer required" message (#27 item E-series, 3.12x).
  - The invalid-answer message is a dialog with a heading (3.68).
  - Learners could get stuck on the correct feedback layer after exiting and resuming (3.69).
  - Feedback layers on revisit follow the Slide Properties revisit setting (3.114).
  - "Learners couldn't continue after submitting essay questions" (3.77).
  - Source: [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)

### Inferences
- UNVERIFIED (prior knowledge) **Form View ribbon** (Question Tools / Design tab):
  - **Score:** "By Question" or "By Choice".
    - By Question: points for correct (default 10) and points for incorrect (default 0; negative values allowed).
    - By Choice: each choice gets its own points, which may be negative. There is also a cap ("Limit points to" a minimum and maximum) and a partial-credit option for multiple response.
  - **Feedback:** "By Question" (Correct / Incorrect layers), "By Choice" (one feedback per choice) or "None" (no feedback layers; often used for "submit all at once" assessments).
  - **Attempts:** 1 to 10, or Unlimited. Default is 1. With more than 1 attempt, the Try Again layer appears until the last attempt.
  - **Shuffle:** "Answers" or "None". Some choices can be locked to stay in place.
  - **Per feedback row:** branching ("Branch to the following" slide), feedback audio and points.
- UNVERIFIED: a question slide gets an auto-generated trigger, "Submit interaction when the user clicks Submit" (the player Submit button or a custom button). The interaction can also be submitted on Next.
  - **"Submit all at once" pattern:** set Feedback = None and let the learner move on with Next. Each question is submitted as the learner leaves it. Storyline has no single quiz-level "submit all" switch; that switch belongs to Quizmaker.
  - Slide Properties on a question slide can show or hide the player's Prev, Next and Submit buttons.
- UNVERIFIED: there is no native **per-question** time limit. The timer is per quiz, set on the result slide.
- A review-feedback layer per question (a review banner showing correct, incorrect or incomplete, plus custom post-quiz review feedback) is part of the parity surface. The theme colours for correct and incorrect "icons and review banners" (3.65) support this.

### Gaps
- I could not fetch exact default point values, attempt-count ranges, the "Limit points" or partial-credit option names, the shuffle lock options, or the complete list of freeform drag-and-drop options from official pages.
- I found no source for negative scoring behaviour, for example whether a question score can go below 0.

---

## 3. Question banks, result slides, Results variables, retry, review and submit

### Takeaway
Result slides come as Graded, Survey, Blank or Combined. The default passing score is 80%. The quiz timer is optional. Retry, review and print buttons are optional. Combined result slides can require each quiz to be passed (3.57) and have their retry button disabled. Banks draw a set number of questions at random, and can lock questions in place.

### Cited Findings
- **Result slide types:**
  - Graded: tracks the quiz score.
  - Survey: for non-graded questions.
  - Blank: you design it from scratch.
  - Combined: merges several quiz results into one final result slide.
  - Source: [B Online Learning](https://bonlinelearning.com/using-result-slides-in-articulate-storyline/)
- **Result slide settings:**
  - Questions in the current scene are selected by default; questions or result slides from anywhere in the course can be selected.
  - The passing score defaults to 80%.
  - The timer is optional.
  - An optional setting counts only questions the learner viewed, so unviewed questions don't count toward the passing score.
  - Source: [B Online Learning](https://bonlinelearning.com/using-result-slides-in-articulate-storyline/) (this source also describes a "Quiz type" drop-down with Final / Pre / Knowledge Check. That does not match Storyline 360 as I know it; treat it as suspect.)
- **Variables are created automatically,** in the form `<SlideName>.PassPoints`, `.PassPercent`, `.ScorePercent` and `.ScorePoints`. The learner passes when ScorePercent ≥ PassPercent. Triggers and Success / Failure layers are created automatically. — [B Online Learning](https://bonlinelearning.com/using-result-slides-in-articulate-storyline/)
- **Aug 23, 2022, 3.67:**
  - "Assign unique names to your quiz result slides, making it easy to identify the corresponding built-in variables for each quiz."
  - "combine multiple must-pass quizzes into a final result slide using a prebuilt template."
  - Source: [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Oct 26, 2021, 3.57:** "Easily control how combined result slides get scored when learners must pass each quiz to pass the course." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Jun 21, 2022, 3.65:** new result slide designs, plus "Define theme colors for correct and incorrect quiz elements, such as icons and review banners". — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Mar 3, 2026, 3.112:** "Simplify reporting with a built-in option that rounds quiz scores to whole numbers." The test plan places it in Quiz Settings. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Result slides can carry optional review, retry and print buttons. — [Articulate "Storyline 360 All Features"](https://www.articulate.com/360/storyline/all/) (via search snippet)
- The retry button is disabled on combined result slides. — search summary of [User guide "Adding Result Slides"](https://community.articulate.com/kb/user-guides/storyline-360-adding-result-slides/1083983)
- **Retry:** the Options-tab checkbox "Allow user to retry quiz" adds a retry button and automatically adds triggers that reset the quiz results and jump back to the first question. A **Review Results** trigger exists. — [Omniplex Learning](https://omniplexlearning.com/insights/blog/articulate-storyline-360-allowing-your-users-to-only-retry-the-questions-they-got-wrong/)
- A community question about capping retries at two suggests the result slide has no built-in retry limit. — search summary; weak evidence
- **Question banks:** you can have several per project, draw a set number of questions per attempt, and randomize them. — [Michelle Johnson E-Learning](https://www.michellejelearning.com/blog/5-smart-quizzing-amp-assessment-in-storyline-360)
- Locked questions exist in banks. The 3.57 fix (Oct 26, 2021) reads: "Learners couldn't retry question bank quizzes that included locked questions." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Retry-incorrect-only exists natively** by 2023. The 3.80 fix (Sep 19, 2023) reads: "When retrying incorrect questions, the first question briefly displayed even when you got it right." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27). The Omniplex article, written for Storyline 2, says this was not possible out of the box at the time.
- **Timer behaviour (fixes):**
  - The quiz timer could speed up (3.57).
  - Timers paused when the browser tab was switched (3.57, Oct 26, 2021), so the timer must keep running in background tabs.
  - Timers reset to zero on refresh or resume (3.60, Jan 2022), so the timer persists across resume.
  - "Timed quizzes didn't end when the time limit was exceeded" (3.101, Jun 24, 2025).
  - Source: [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Print results:** "the prompt to enter the learner's name was 'undefined'" (3.79). Printing therefore prompts for the learner's name. "The print results report.html file didn't include every quiz and survey response when learners resumed the course" (3.75). Printing generates a report.html that lists every quiz and survey response. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Review mode fixes:**
  - "Question and lightbox slides were blank when a quiz review was resumed" (3.94). Review mode survives resume.
  - "Hover states for answer choices remained visible during quiz review" (3.86). Review mode disables interaction.
  - "Restart-course triggers didn't reset question slides to their initial states" (3.94).
  - "The final score for quizzes with branching could display incorrectly when refreshing the browser" (3.77).
  - "In the player menu, question bank slides weren't highlighted when selected or visited" (3.80). Bank draws appear in the menu.
  - "Slide notes were missing ... for question bank slides" (3.72).
  - Source: [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Passing score persistence fix:** "The passing score for a quiz would reset when closing and reopening the Quiz Settings window" (3.58, Nov 30, 2021). — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)

### Inferences
- UNVERIFIED (prior knowledge) **Result Slide Properties:**
  - Result type: Graded / Survey.
  - "Calculate results for": selected questions, or selected result slides for a Combined slide.
  - Passing score in percent.
  - Timer: a time limit in hh:mm:ss, with the format shown as time elapsed or time remaining.
  - Options tab:
    - "Allow user to review quiz" with sub-options "Show correct/incorrect" and "Show user's response"/"Show correct answers"; exact labels uncertain.
    - "Allow user to retry quiz", with an option to reset all questions or incorrect questions only.
    - "Allow user to print results", with the option to include question details or results only.
- UNVERIFIED: the built-in variables for a result slide named X are X.ScorePoints, X.ScorePercent, X.PassPoints and X.PassPercent. The first result slide's default name is "Results". This is consistent with the B Online Learning finding above.
- UNVERIFIED trigger actions:
  - **Submit results**, which sends to the LMS. It is auto-added on result slide timeline start.
  - **Review results**, which enters review mode: it jumps to the first question; questions show the learner's answer and the correct answer plus the Review layer; navigation is read-only; a "Return to results" or Next action goes back to the result slide.
  - **Reset results**, which clears answers and redraws bank questions. It has an "Incorrect questions only" option.
  - **Submit interaction**.
- UNVERIFIED bank draw settings ("Draw from question bank"):
  - Draw all questions, or a random N.
  - Shuffle "Randomly" or keep the bank order.
  - Lock specific questions to fixed positions, or include them always.
  - Multiple banks can be drawn on separate draw slides that feed one result slide.
  - Retry redraws a new random set.
- Parity must-haves backed by the fixes above:
  - The timer keeps running in background tabs and survives resume.
  - The timer forces the quiz to end.
  - Print prompts for a name and produces a full report.html.
  - Review mode survives resume.
  - Retry-incorrect-only skips correctly answered questions.
  - Scores can be rounded to whole numbers (3.112).

### Gaps
- I could not verify the exact Options-tab labels, the timer format options, survey result slide behaviour or variables, the exact combined-scoring options ("must pass each quiz" versus a passing score for the combined score), or whether there is a retry attempts limit. The official "Adding Result Slides" page was unreachable.
- I could not verify the exact labels in the bank draw dialog.

---

## 4. LMS reporting (interactions, interaction types, tracking options, status options)

### Takeaway
For each question Storyline reports to the LMS:
- an interaction ID that encodes scene, question draw and slide;
- a type;
- the learner's response and the correct response;
- the weighting (since 3.71);
- the question text, but only in SCORM 2004, xAPI and cmi5.

It supports SCORM 1.2, SCORM 2004, AICC, xAPI and cmi5. Since 3.58 it can also send to an LRS alongside or without an LMS. I could not confirm the exact mapping from question type to cmi interaction type from a primary source.

### Cited Findings
- Per-question data is sent through SCORM/AICC:
  - an ID that encodes scene, question draw and slide;
  - a type such as True/False or Multiple Choice;
  - the learner's response;
  - the correct response.
  - Question text is sent only when publishing for SCORM 2004 or Tin Can (xAPI).
  - Source: search summary of the Articulate community thread ["Report Individual Quiz Answers to LMS?"](https://community.articulate.com/discussions/discuss/report-individual-quiz-answers-to-lms/812090/replies/812100) (not fetched)
- A SCORM 1.2 Storyline course was seen reporting `cmi.interactions.0.type: Choice`. In SCORM 2004, question text lands in `cmi.interactions.n.description` (a field SCORM 1.2 does not have). — search summary of the Articulate thread ["Issue with cmi.interaction data when published as SCORM 1.2"](https://community.articulate.com/discussions/discuss/issue-with-cmi-interaction-data-when-published-as-scorm-1-2/1212802) (not fetched)
- **3.71 (Dec 13, 2022):** question weighting is reported for cmi5, SCORM 2004, SCORM 1.2 and AICC. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Nov 30, 2021, 3.58:**
  - "Track learners' progress in a learning record store (LRS)—even if you don't have a learning management system (LMS). You can send results to an LRS, an LMS, or both."
  - Custom xAPI statement triggers.
  - An xAPI debugger.
  - Source: [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- "Tin Can API" was renamed to "xAPI" in the UI (3.61, Feb 2022). — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Reporting fixes:**
  - "Courses published using cmi5 reported incorrect quiz percentage scores to LMSs" (3.92, Sep 17, 2024).
  - "Courses could report a passed status to an LMS when learners resumed the course even though they failed a quiz" (3.79).
  - Custom variables weren't sent in xAPI, and course completion triggers stopped working (3.60).
  - "Essay question types published in SCORM sometimes cut off long text answers" (3.103).
  - Source: [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- The "Reporting and Tracking Options" window is opened from Publish > LMS > Reporting and Tracking. — [#27 E319](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- The supported standards are SCORM, AICC, xAPI (Tin Can) and cmi5. Tracked data includes completion status, individual question responses and final scores. — [Michelle Johnson E-Learning](https://www.michellejelearning.com/blog/5-smart-quizzing-amp-assessment-in-storyline-360)
- A published Storyline xAPI "all questions" sample package exists for testing the statements. — [elearningplugins/xapi-examples](https://github.com/elearningplugins/xapi-examples) (files `storyline/tin-can-all-questions-small.zip`, `scorm/SL360_LMS_SCORM_1_2.zip`, `scorm/SL360_LMS_SCORM_2004.zip`, `storyline all questions.story`)

### Inferences
- UNVERIFIED (prior knowledge) **type mapping:**
  - True/False → true-false.
  - Multiple Choice, Multiple Response, Pick One, Pick Many, Hotspot and freeform Pick One / Pick Many → choice.
  - Fill-in-the-Blank, Text Entry, Short Answer and Word Bank → fill-in.
  - Essay → fill-in in SCORM 1.2 (cut short); long-fill-in or other in SCORM 2004.
  - Matching (both kinds) and Drag and Drop → matching.
  - Sequence and Ranking → sequencing.
  - Numeric and How Many → numeric.
  - Likert → likert.
  - Shortcut Key → other or fill-in.
  - Survey interactions carry no correct response and report a result of "neutral".
  - Interaction ID pattern: `Scene{n}_QuestionDraw{n}_Slide{n}`, with suffixes `_ChoiceType`/`_MatchingType` etc. and a timestamp, for example `Scene1_Slide3_MultiChoice_0_0`. Exact format unconfirmed.
- UNVERIFIED **Reporting and Tracking Options** (LMS tab):
  - LMS: SCORM 1.2 / SCORM 2004 (2nd, 3rd or 4th edition) / AICC / xAPI / cmi5.
  - "Reporting status to LMS as": Passed/Incomplete, Passed/Failed, Completed/Incomplete, Completed/Failed. For SCORM 2004 this sets success and completion separately.
  - Tracking tab, multiple criteria (added around 2021): "When the learner has viewed N slides" (or "the number of slides viewed"), "Using quiz result" (pick a result slide), and "Using triggers" (Complete Course trigger). Since 2021 more than one criterion can be combined, and completion fires when any criterion is met.
  - Also: an LMS course identifier, title, description, version, duration and keywords; an LRS setting; and an "Exit course" behaviour.

### Gaps
- No fetched primary source confirms the exact interaction-type mapping, the ID format, the result values (correct / incorrect / neutral / unanticipated) or the exact Tracking-tab labels. The fastest way to close this gap is to unzip `SL360_LMS_SCORM_2004.zip` or `tin-can-all-questions-small.zip` from [xapi-examples](https://github.com/elearningplugins/xapi-examples) and read its runtime output. I did not download these; that needs the user's permission.
- I could not get a dated source for when multiple tracking criteria were introduced. It is believed to be 2021; unverified.

---

## 5. 2025–2026 additions (accessible Likert, pretest / skip-ahead, AI-generated questions, new types)

### Takeaway
The quiz changes confirmed for 2025–2026 are:
- an accessible built-in Likert (Feb 17, 2026, build 3.111);
- rounding quiz scores to whole numbers (Mar 3, 2026, build 3.112);
- a character limit on text-entry fields (Apr 29, 2025, build 3.99);
- applying question settings across slides with AI Chat (Apr 14, 2026, build 3.115);
- broader AI quiz generation (Sep 29, 2026, build 3.127);
- a beta built-in learner-facing AI learning assistant (Apr 30, 2026).

I found no evidence of a native pretest or skip-ahead feature in Storyline. It appears only in other Articulate products, and only as a guess.

### Cited Findings
- **Sep 17, 2024, 3.92:** "AI Assistant launched! ... Compose effective copy and generate high-quality quizzes, summaries, and imagery." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Sep 29, 2026, 3.127:** "AI quiz generation now supports more question types, improves the quality and accuracy of questions and answers based on your source content, and provides a summary with links to relevant slides." The AI Assistant entry reads: "grounds questions and answers in your source content". — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Apr 14, 2026, 3.115:** "Set up quizzes faster and more consistently by applying question-level settings across multiple slides with AI Chat." — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Feb 17, 2026, 3.111:** the accessible built-in Likert scale. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27); [Articulate blog Q1 2026](https://www.articulate.com/blog/articulate-feature-release-whats-new-in-q1-2026/)
- **Mar 3, 2026, 3.112:** the option to round quiz scores to whole numbers. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Apr 30, 2026 (AI Assistant, beta):** "Support learner success with a built-in learning assistant that answers questions, explains concepts, and keeps training on track." This is learner-facing in published output. — [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Rise-only, not Storyline:**
  - AI fill-in-the-blank and matching questions (Apr 7, 2025).
  - Choosing the question type upfront (Feb 13, 2025).
  - Converting uploaded questions into knowledge checks (Feb 24, 2026).
  - Source: [#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)

### Inferences
- The AI quiz generation flow in a clone is: pick source content (slides), generate N questions of the chosen types, insert them as question slides, and show a summary that links back to the source slides (3.127).

### Gaps
- No source names a "Skip-ahead" or "pretest" feature for Storyline 360. The usual Storyline pattern is a result slide plus triggers that branch or jump. Treat a dedicated pretest feature as **not found / unverified**.
- I could not confirm which question types the 3.127 AI quiz generation supports.
- The version history covers builds up to 3.127 (Sep 29, 2026). Builds released in Oct–Nov 2026 were not covered.
