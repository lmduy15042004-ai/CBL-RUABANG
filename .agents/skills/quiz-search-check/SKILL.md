---
name: quiz-search-check
description: Validate Cỏ Ba Lá review search, shared annotations and group autosave on synthetic data after changes to the quiz editor or quiz synchronization.
---

Read AGENTS.md, docs/SYNC.md and docs/SEARCH-RESEARCH.md. Keep fixtures local. Use no production accounts or external AI services.

1. Run `node tests/group-study.cjs` and `npm run test:repeat`. Exercise typing through a refresh and a second edit after acknowledgement. Confirm pending data remains scoped and stale updates cannot replace another member’s work.
2. Run `CBL_TEST_WEBKIT=1 npm run test:browser` with the installed Chromium path as described in docs/TESTING.md. Check the shared stem and option marks after redraw, 10 seconds of idle time and cursor behavior. Keep individual marks separate.
3. Confirm search finds Vietnamese text without accents, quoted phrases and multiple answers before completion. Check medical signs and decimals. Verify the preview makes no write and excludes private attempts. Run `npm run check` with the changed asset paths.
4. Report observed results, skipped checks and regressions. Do not merge or deploy without authorization.
