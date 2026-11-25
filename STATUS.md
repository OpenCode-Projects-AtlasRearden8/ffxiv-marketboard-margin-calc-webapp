# STATUS

## What was built

A complete, static, local-first FFXIV marketboard margin calculator.

Core features:

- Craft-vs-buy comparison with a **Craft it / Buy it / Skip it / Craft or buy**
  recommendation.
- Configurable **retainer tax** (5% default) applied to sale prices.
- Separate **material** and **crystal** cost lines.
- **Yield per craft**, automatic craft rounding, and leftover inventory.
- **Profit per slot** using a configurable stack size per marketboard listing.
- Per-item stats: craft cost per unit, net sale, profit per unit, margin,
  profit per slot, slots used, tax per unit, break-even sell price, and buy
  profit.
- Portfolio summary: net revenue, craft cost, total profit, average margin,
  slots used, and estimated tax paid.
- **JSON import/export** with validation, clamping, and defensive parsing.
- **Automatic localStorage saving** under `ffxiv-mb-margin-calc:v1`.
- Responsive dark UI, keyboard-friendly controls, skip link, labels, and live
  save status.
- No external dependencies, no network calls, no analytics, no game assets.

Files:

```text
index.html            App shell and static copy
styles.css            Responsive dark theme
app.js                UI, autosave, import/export, event handling
calc.js               Pure margin math, UMD for browser + Node
serve.js              Dependency-free local preview server
tests/calc.test.js    32 tests for the margin math and data handling
README.md             Usage, formulas, JSON format, credits
LICENSE               MIT
STATUS.md             This file
```

## How to run

Open the app directly:

```bash
# Double-click index.html, or:
xdg-open index.html
```

Or serve it locally:

```bash
npm run serve
# http://127.0.0.1:4173
```

Run the tests (no install needed):

```bash
npm test
```

Requirements: a modern browser; Node.js 18+ only for the tests and preview
server. Verified with Node.js 20.19.2.

## Verification results

Verified on 2026-11-25:

- `npm test` — **32 tests passed, 0 failed**. Covers craft cost, crystal costs,
  retainer tax, tax-rate normalization, yield rounding, leftovers, profit per
  slot, stack sizing, craft-vs-buy recommendations, ties, skips, break-even
  pricing, zero/negative inputs, totals, sanitization, prototype-pollution
  resistance, JSON parse/serialize round-trips, and formatting.
- `node --check` on `calc.js`, `app.js`, and `serve.js` — passed.
- `html-validate@9 index.html` — **0 errors**.
- Served app check with jsdom `fromURL` — page loaded with **0 console/jsdom
  errors**, rendered 1 sample item card and 6 summary cards, showed the
  expected `Craft it` verdict and `+2,310` profit per unit.
- jsdom UI smoke run — passed add item, duplicate, remove, add/remove material
  lines, tax-rate changes, debounced autosave, reload from localStorage, JSON
  export Blob creation, clear-all, restore sample, successful JSON import, and
  malformed-JSON error handling.
- HTTP checks while served — `index.html`, `styles.css`, `app.js`, and
  `calc.js` all returned 200.
- Headless Chrome was unavailable in this environment (it hangs even on a
  trivial `data:` URL), so no screenshot-based visual regression test was run.
  DOM behavior was covered with jsdom instead.

## Known gaps

- Prices are entered manually. There is no marketboard API, Universalis
  integration, or automatic price refresh.
- Tax is a simple percentage estimate. In-game rounding, travel costs, and
  market volatility are not modeled.
- There is no recipe database, auto-fill, HQ/quality simulation, or crafting
  rotation planner.
- Slot planning counts slots used but does not track a retainer's total slot
  capacity or multiple retainers.
- JSON import replaces current items; it does not merge two datasets.
- English-only UI and gil-only money display.
- No service worker or PWA install support. The app is static and local-first,
  but offline use requires the local files or a previously served copy.
- Browser localStorage can be cleared by the user or the browser; JSON export
  is the backup path.
- Responsive layout was reviewed in CSS but not visually tested in a real
  browser in this environment.

## Credits and license

Built by **Asdale Dynamics, LLC**.

MIT License. See [LICENSE](LICENSE).

Copyright (c) 2026 Asdale Dynamics, LLC

Fan-made tool. FINAL FANTASY XIV is a trademark of Square Enix. Not affiliated
with, endorsed by, or sponsored by Square Enix. No game assets are included.
