# ADR 0001: One renderer per block

**Status:** accepted (Phase 0)

**Context.** The abandoned CourseSmith implemented every block three times: a React editor, a React view, and a separate vanilla-JS export player. They drifted apart, and blocks silently broke in exported packages.

**Decision.** Each block is implemented once, as a React component in `@courseforge/blocks`. The editor canvas, preview, web share and every LMS export render through `BlockRenderer`. Exports ship the prebuilt `apps/player` bundle plus the course JSON.

**Consequences.** The exported player includes React (about 60 KB gzipped), which is acceptable for consistency. Editing affordances in the studio wrap these components rather than replacing them.
