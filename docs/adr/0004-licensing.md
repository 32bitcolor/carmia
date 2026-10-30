# ADR 0004: Split licensing

**Status:** accepted (2026-10-29)

**Decision.** The studio and server are AGPL-3.0, which prevents closed SaaS forks. Everything that ships inside an exported course (schema, design, motion, blocks, player) and the Rise importer are MIT, so organisations can put exported packages in any LMS without copyleft concerns.

**Note.** GSAP is avoided: it's free to use but under a proprietary licence with terms about competing visual builders. Motion (MIT) is used instead.
