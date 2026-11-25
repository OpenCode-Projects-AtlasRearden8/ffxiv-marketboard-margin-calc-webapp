# FFXIV Marketboard Margin Calculator

A local-first, static web app for FFXIV crafters. Work out whether it is
cheaper to **craft or buy**, then see real profit after **retainer tax**,
**crystal costs**, and **marketboard slot usage**.

No build step, no accounts, no network calls, no game assets. Your data stays in
your browser and can be moved with JSON import/export.

> Fan-made tool. FINAL FANTASY XIV is a trademark of Square Enix. This project
> is not affiliated with, endorsed by, or sponsored by Square Enix.

## Features

- **Craft vs. buy** comparison, including a clear craft / buy / skip / tie
  recommendation.
- **Retainer tax** at a configurable rate (5% by default), applied to the sale
  price.
- **Crystal costs** tracked separately from materials.
- **Profit per slot** based on how many units you put in each marketboard
  listing, plus total slots used.
- **Yield per craft** with automatic rounding and leftover inventory shown.
- **Per-item and portfolio summaries**: revenue, craft cost, profit, average
  margin, tax paid, and slots used.
- **JSON import/export** for backups and sharing.
- **Automatic localStorage saving** in the current browser.
- **Responsive, keyboard-friendly UI** with no external dependencies.

## Quick start

Option 1 — just open the app:

```bash
# Open index.html in any modern browser (double-click works).
```

Option 2 — serve it locally (recommended for a consistent browser origin):

```bash
npm run serve
# then visit http://127.0.0.1:4173
```

`npm run serve` uses the included `serve.js`, a tiny dependency-free static
server. You can also use any static file server you prefer.

### Run the tests

Requires Node.js 18+ (tested on Node 20). There are no dependencies to install.

```bash
npm test
```

The test suite uses Node's built-in test runner and covers the margin math,
tax handling, yield rounding, profit per slot, craft-vs-buy recommendations,
input sanitization, and JSON round-tripping.

## How to use it

1. Set your **retainer tax rate** (default 5%).
2. Add an item and fill in:
   - **Qty to sell** — how many finished units you plan to sell.
   - **Yield / craft** — how many units one craft produces.
   - **Stack / slot** — how many units fit in one marketboard listing. Profit
     per slot uses this.
   - **Sell price ea.** — the marketboard price per unit.
   - **Buy price ea.** — optional; the price to buy the finished item. Leave it
     blank or 0 to skip the craft-vs-buy comparison.
3. Add **materials** and **crystals** with quantity and unit price.
4. Read the result:
   - **Profit / unit** and **margin** show whether the craft is worth it.
   - **Profit / slot** shows the return per retainer market slot.
   - **Break-even sell** is the lowest price that covers your craft cost after
     tax.
   - The badge recommends **Craft it**, **Buy it**, **Skip it**, or **Craft or
     buy** when the two options are within half a gil.

Use **Duplicate** to compare variants, **Export JSON** for a backup, and
**Import JSON** to restore or share a setup.

## The math

All money is in gil. Calculations are unrounded internally; the interface
rounds for display.

| Value | Formula |
| --- | --- |
| Material cost / craft | Σ (material qty × unit price) |
| Crystal cost / craft | Σ (crystal qty × unit price) |
| Craft cost / craft | material cost + crystal cost |
| Crafts needed | ceil(quantity to sell ÷ yield per craft) |
| Total craft cost | craft cost / craft × crafts needed |
| Craft cost / unit | total craft cost ÷ quantity to sell |
| Tax / unit | sell price × tax rate |
| Net sale / unit | sell price − tax / unit |
| Profit / unit | net sale / unit − craft cost / unit |
| Total revenue | net sale / unit × quantity |
| Total profit | total revenue − total craft cost |
| Margin | total profit ÷ total craft cost × 100 |
| Slots used | ceil(quantity ÷ stack size) |
| Profit / slot | total profit ÷ slots used |
| Break-even sell | craft cost / unit ÷ (1 − tax rate) |
| Buy profit | total revenue − (buy price × quantity) |

If yield does not divide the quantity evenly, the calculator crafts the extra
units and shows them as **leftover**. They are paid for but not counted as sold,
so you can see the true cash cost of the batch.

Tax in FFXIV may round in-game, and prices move quickly. Treat the output as a
planning estimate, not a guarantee.

## JSON format

Export produces a file like this:

```json
{
  "version": 1,
  "settings": {
    "taxRate": 0.05,
    "currency": "gil"
  },
  "items": [
    {
      "id": "item-example",
      "name": "Example Item",
      "quantity": 10,
      "yieldPerCraft": 1,
      "stackSize": 1,
      "sellPrice": 5000,
      "buyPrice": 4200,
      "materials": [
        { "name": "Example Material", "qty": 3, "unitPrice": 800 }
      ],
      "crystals": [
        { "name": "Fire Shard", "qty": 2, "unitPrice": 20 }
      ],
      "notes": ""
    }
  ]
}
```

Notes:

- `taxRate` is a fraction (`0.05` = 5%). Imports also accept whole percentages
  such as `5`.
- Import validates and normalizes data, clamps negative numbers, caps item and
  line counts, and ignores unknown fields.
- Importing replaces the items currently in the browser. Export a backup first
  if you need one.

## Privacy and safety

- Everything runs in your browser. There are no analytics, trackers, API keys,
  or network requests.
- Data is stored under the localStorage key `ffxiv-mb-margin-calc:v1`.
- Clearing the app's data or using **Clear all** removes it. Use **Export
  JSON** for backups.
- Imported files are parsed defensively and never executed.

## Project structure

```text
.
├── index.html            # App shell
├── styles.css            # Dark, responsive theme
├── app.js                # UI, localStorage, import/export
├── calc.js               # Pure margin math (UMD: browser + Node)
├── serve.js              # Dependency-free local static server
├── tests/
│   └── calc.test.js      # Node test suite for the math
├── LICENSE               # MIT
└── README.md
```

`calc.js` is intentionally dependency-free and framework-free so the math can be
tested directly with `require('./calc.js')`.

## Browser support

Modern evergreen browsers (Chrome, Edge, Firefox, Safari). The app uses standard
DOM, `localStorage`, `Blob`, and ES5-compatible application code with no
transpiler.

## License and credits

MIT License. See [LICENSE](LICENSE).

Copyright (c) 2026 Asdale Dynamics, LLC

Built by **Asdale Dynamics, LLC** — beginner-friendly AI education, books, and
practical local-first tools. More at
[dylanasdale.github.io](https://dylanasdale.github.io).

This is an unofficial fan project. FINAL FANTASY XIV and all related trademarks
belong to Square Enix. No game assets are included in this repository.
