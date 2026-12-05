# Behaviour to verify against a licensed Storyline 360

The engine implements these as best guesses (tagged `SPEC-U` in code). Each needs a test slide in real Storyline 360. Once verified, fix the engine if needed, update the engine test, and remove the tag. Numbers refer to the gaps in §16 of `docs/research/storyline-research.md`.

| # | Behaviour as implemented | Where | Spec gap |
|---|---|---|---|
| 1 | New slides default to **Slide advances: By user** | `schema.ts` SlideProps | #11 |
| 2 | Mixed AND/OR conditions evaluate **left to right**, with no precedence | `values.ts` joinConditions | #3 |
| 3 | A navigation action (jump, restart, exit) **ends** the remaining triggers for that event | `runtime.ts` fire / gen | #4 |
| 4 | "Variable changes" runs **after** the current trigger list, breadth-first. It doesn't fire when the value is unchanged. JavaScript `SetVar` fires it too | `runtime.ts` batch / setVar | #4, #26 |
| 5 | State drawing priority: Disabled/Hidden > Down > Hover > persistent (Selected / Visited / custom) | `runtime.ts` object() | #10 |
| 6 | Clicking a Selected object outside a button set toggles it back to Normal (or Visited). Inside a set it stays Selected | `runtime.ts` autoClickState | #10 |
| 7 | Built-in state changes from a click happen **before** that click's triggers run, so conditions see the new state | `runtime.ts` pointerAction | #4 |
| 8 | "Show layer" on a layer that's already visible does nothing (no restart) | `runtime.ts` showLayer | #4 |
| 9 | Resuming a slide closes its layers; the base timeline continues from where it was, and "timeline starts" doesn't fire again | `runtime.ts` enterSlide | #4 |
| 10 | Next slide on the last slide of a scene continues into the next scene | `runtime.ts` goNext | #5 |
| 11 | Jumping to a slide from inside a lightbox closes the lightbox. The slide underneath pauses while a lightbox is open. "Slide advances automatically" doesn't fire inside a lightbox | `runtime.ts` goTo / openLightbox | #5 |
| 12 | Seekbar dragging doesn't fire timeline triggers | `runtime.ts` seek | #13 |
| 13 | "Show Always" objects are visible for the whole timeline | `runtime.ts` isVisible | #13 |
| 14 | Divide by zero leaves the variable unchanged | `runtime.ts` adjust | #5 |
| 15 | Booleans in `%var%` references show as "True"/"False" | `values.ts` formatValue | — |
| 16 | An object condition "is Hidden" is also true for objects outside their timeline window | `runtime.ts` test | #3 |
| 17 | "Restore on mouse leave" undoes state changes and layers shown by hover triggers, and defaults to on | `schema.ts` When hover | #2 |
| 18 | Menu.* variables follow project order (until a custom menu exists) | `builtins.ts` | #24 |

## Quickest way to check

Build one "engine conformance" .story with a slide per row above. Each slide writes what happened into a text variable shown on screen. Publish it, then click through it once in Storyline's preview. A screen recording of that run is enough to settle every row.
