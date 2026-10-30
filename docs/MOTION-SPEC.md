# CourseForge Motion Spec (v0.1, Phase 0)

Rise gives authors one switch: block entrance animations on or off. CourseForge gives every course a **motion personality**, every block a choice of **entrance**, and every interaction a purposeful **transition**, while staying smooth and accessible.

## 1. Rules

1. **Purpose.** Motion shows origin, relationship or change of state. If it does none of these, it's off by default.
2. **Compositor only.** Animate `transform`, `opacity`, `filter` and `clip-path`. Never `top/left/width/margin`. Height changes use Motion's layout animation or `grid-template-rows: 0fr → 1fr`.
3. **Fast in, faster out.** Entrances 300–700ms; exits about 60% of their entrance duration.
4. **Physical.** Interactive elements (cards, toggles, drag) use springs; entrances use eased tweens.
5. **Once.** Scroll entrances play once per page view. Re-scrolling never replays them.
6. **Never block reading.** Content is readable within 150ms of entering view, whatever the delay or stagger. Total stagger in one block is capped at 600ms.
7. **Reduced motion is a first-class mode**, not a disabled one (section 5).

## 2. Personalities (motion tokens)

A personality sets every motion token at once. Brand kits can pick one or override tokens.

| Token | calm | crisp (default) | playful | cinematic |
|---|---|---|---|---|
| `duration-base` | 600ms | 420ms | 480ms | 800ms |
| `distance` (entrance travel) | 16px | 24px | 32px | 48px |
| `ease-enter` | cubic-bezier(.22,.61,.36,1) | cubic-bezier(.2,.8,.2,1) | cubic-bezier(.34,1.4,.64,1) (slight overshoot) | cubic-bezier(.16,1,.3,1) |
| `stagger` | 80ms | 55ms | 70ms | 110ms |
| `spring` (stiffness / damping) | 170 / 26 | 300 / 30 | 260 / 18 | 120 / 22 |
| `blur` (entrance blur start) | 0 | 0 | 0 | 8px |

Durations derive from `duration-base`: `fast = 0.4×`, `base`, `slow = 1.6×`.

## 3. Entrances (per block)

Authors choose an entrance per block. "Auto" uses the personality's default for that block type.

| Entrance | Description |
|---|---|
| `none` | Appears immediately |
| `fade` | Opacity 0 → 1 |
| `rise` (default) | Fade + translateY(`distance`) → 0 |
| `slide-left` / `slide-right` | Fade + translateX(±`distance`) |
| `scale` | Fade + scale 0.96 → 1 |
| `blur` | Fade + blur(`blur` or 10px) → 0 + small rise |
| `reveal` | clip-path inset wipe from bottom (images, bands) |
| `zoom-out` | Image scale 1.12 → 1 inside its frame, frame fades (images, heroes) |

**Stagger children.** Blocks with repeated children (list items, flashcards, gallery tiles, stats, accordion rows, process steps) can stagger them: `none`, `sequence` (in order), `cascade` (in order, with overlap). The block container enters first, then its children.

**Trigger.** Entrances start when 15% of the block is in view (IntersectionObserver, `rootMargin: 0px 0px -10% 0px`). Blocks already in view on page load enter in document order with a 60ms step after first paint.

**Scroll-linked** (opt-in per block): `parallax` (media moves at 0.85× scroll speed inside its frame) and `progress` (opacity/scale tied to scroll position). Uses CSS `animation-timeline: view()` where supported, Motion's `useScroll` otherwise.

## 4. Interaction transitions

| Element | Motion |
|---|---|
| Accordion | Panel height animates (layout); chevron rotates 180° with a spring; content fades in 80ms after height starts |
| Tabs | Active indicator glides between tabs (shared `layoutId`); panel content crossfades with a 12px directional slide matching tab order |
| Flashcard | 3D flip on Y axis, `perspective: 1200px`, spring; a highlight sweeps across during the flip; back face hidden with `backface-visibility` |
| Knowledge check | Choice selection: spring scale 0.98 → 1, check icon draws in (stroke-dashoffset). Submit: correct = soft success pulse + feedback panel expands; incorrect = 2-cycle 6px horizontal shake (skipped in reduced motion) + feedback panel |
| Buttons / cards | Hover lift −2px with an elevation step (spring); press scale 0.98 |
| Continue gate | Button morphs into a divider line as the next section reveals; revealed blocks enter in sequence |
| Stats | Numbers count up (ease-out over `slow`) when entering view, using tabular numerals so width doesn't jitter |
| Lesson change | View Transition: old lesson fades out and up 12px, new fades in and up; sidebar progress ring animates its fill |
| Progress ring | Stroke animates to its new value with a spring |

## 5. Reduced motion

Triggered by `prefers-reduced-motion: reduce` **or** the learner's "Reduce motion" toggle in the player (persisted).

- Entrances become a 150ms opacity fade (or `none` if the learner picks "Off").
- No translate, scale, blur, parallax, shake, overshoot or 3D flip. A flashcard flip becomes a crossfade.
- Count-ups show the final value immediately.
- Layout changes (accordion height) happen instantly or within 100ms.

## 6. Performance contract

- 60fps on a 4×-throttled CPU (Playwright trace in CI) for the golden lessons.
- `will-change` only during an animation, removed afterwards.
- No more than 12 elements animating at once.
- Off-screen blocks don't animate. Blocks scrolled past before their entrance completes snap to their final state.

## 7. Editor (later phases)

Authors can preview any block's entrance in place (replay button), scrub its timeline, and play the whole lesson's choreography.
