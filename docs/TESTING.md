# Verification

From repo root, install dev dependencies only when necessary. Node 22 is the CI baseline; package contains Playwright version used by the prior fixture environment. Revalidate compatibility if changed.

```sh
npm run check
npm run test:unit
npm run test:repeat
# Browser setup (once, where network/dependency install is authorized):
npm install --no-package-lock --ignore-scripts
npx playwright install chromium
CHROMIUM_PATH="$(node -p "require('playwright').chromium.executablePath()")" npm run test:browser
```

CI runs these on PRs and explicit dispatch, no cron. On Linux CI install Chromium with dependencies. Missing browser binary means a blocked test, not a pass. `session-study.cjs` is a browser regression fixture, not a deployed-site E2E test.

Before changing code, capture baseline or reproducible failure. For sync, include request count / bytes, scope isolation, mutations, retries and concurrent events. Run `npm run test:repeat` after sync changes (3 rounds by default). Add affected feature tests when appropriate; do not reduce existing coverage.

For release, increment version.json and index.html app-version; match version query of every changed local JS/CSS asset. Unchanged assets may retain older query versions. `npm run check -- <changed-asset-paths>` checks changed asset cache-busting explicitly; CI passes changed paths from PR base. For docs-only changes version bump is unnecessary.

Browser acceptance after deployment and with user authorization: Network Fetch/XHR cold and warm, 20 tab/focus changes, one edit from another account, notes/transcript retention, personal progress/history/visibility, all-three completion and group unlock. Compare same workload; provide screenshots or summary. Do not run production fixture writes without permission.

Report: base/head, exact commands and pass/fail/blocked, observed (not estimated) results, rollback. A passing local suite is not production acceptance.
