# ADR 0002: Surfaces and a contrast solver instead of free colour picking

**Status:** accepted (Phase 0)

**Decision.** Blocks never pick colours. They sit on one of six surfaces (page, subtle, raised, brand, brand-tint, inverse). Each surface defines its own text, accent, fill, border and semantic tokens, solved by `@courseforge/design` so they meet WCAG AA for any brand colour. The solver moves lightness only, preserving hue and chroma intent, and records each adjustment.

**Rule that fell out of testing.** Anything visually distinct, like a card, must sit on a real surface (`data-surface="raised"`), not an ad-hoc `color-mix` tint. Tints silently broke accent contrast in the axe gate.

**Colour maths.** Palettes are built in OKLCH. Mixing happens in **OKLab**, because OKLCH interpolation drifts hue (green + blue tinted page gave cyan).
