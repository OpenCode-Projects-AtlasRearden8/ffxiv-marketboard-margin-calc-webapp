'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const calc = require('../calc.js');

function approx(actual, expected, epsilon = 1e-6, message = '') {
  assert.ok(
    Math.abs(actual - expected) < epsilon,
    `${message} expected ${expected}, got ${actual}`
  );
}

function baseItem(overrides = {}) {
  return {
    id: 'item-test',
    name: 'Test Item',
    quantity: 10,
    yieldPerCraft: 1,
    stackSize: 1,
    sellPrice: 5000,
    buyPrice: 4200,
    materials: [{ name: 'Material', qty: 3, unitPrice: 800 }],
    crystals: [{ name: 'Fire Shard', qty: 2, unitPrice: 20 }],
    notes: '',
    ...overrides,
  };
}

test('lineCost multiplies quantity by unit price and ignores junk', () => {
  const cost = calc.lineCost([
    { qty: 3, unitPrice: 800 },
    { qty: 2, unitPrice: 20 },
    { qty: -5, unitPrice: 100 },
    { qty: '4', unitPrice: '2.5' },
    null,
    { qty: 'nope', unitPrice: 50 },
  ]);
  assert.equal(cost, 2400 + 40 + 10);
});

test('lineCost returns 0 for non-arrays', () => {
  assert.equal(calc.lineCost(null), 0);
  assert.equal(calc.lineCost(undefined), 0);
  assert.equal(calc.lineCost({}), 0);
});

test('computeItem calculates craft cost, tax, profit, and margin', () => {
  const result = calc.computeItem(baseItem(), { taxRate: 0.05 });

  assert.equal(result.crafts, 10);
  assert.equal(result.producedUnits, 10);
  assert.equal(result.leftoverUnits, 0);

  approx(result.materialCostPerCraft, 2400);
  approx(result.crystalCostPerCraft, 40);
  approx(result.craftCostPerCraft, 2440);
  approx(result.totalCraftCost, 24400);
  approx(result.costPerUnit, 2440);

  approx(result.taxPerUnit, 250);
  approx(result.netSalePerUnit, 4750);
  approx(result.totalTax, 2500);
  approx(result.totalRevenue, 47500);

  approx(result.profitPerUnit, 2310);
  approx(result.totalProfit, 23100);
  approx(result.marginPercent, (23100 / 24400) * 100);

  assert.equal(result.slotsUsed, 10);
  approx(result.profitPerSlot, 2310);

  approx(result.buyCostTotal, 42000);
  approx(result.buyProfit, 5500);
  approx(result.craftVsBuyDelta, 17600);
  assert.equal(result.bestAction, 'craft');
});

test('crystal cost is included in craft cost', () => {
  const noCrystals = calc.computeItem(
    baseItem({ crystals: [] }),
    { taxRate: 0 }
  );
  const withCrystals = calc.computeItem(baseItem(), { taxRate: 0 });
  assert.equal(withCrystals.totalCraftCost - noCrystals.totalCraftCost, 400);
});

test('yield per craft rounds crafts up and tracks leftovers', () => {
  const result = calc.computeItem(
    baseItem({ quantity: 10, yieldPerCraft: 3 }),
    { taxRate: 0.05 }
  );

  assert.equal(result.crafts, 4);
  assert.equal(result.producedUnits, 12);
  assert.equal(result.leftoverUnits, 2);
  approx(result.craftCostPerCraft, 2440);
  approx(result.totalCraftCost, 9760);
  approx(result.costPerUnit, 976);
  approx(result.totalProfit, 47500 - 9760);
});

test('profit per slot uses stack size and rounds slots up', () => {
  const result = calc.computeItem(
    baseItem({ quantity: 10, stackSize: 4 }),
    { taxRate: 0.05 }
  );

  assert.equal(result.slotsUsed, 3);
  approx(result.profitPerSlot, result.totalProfit / 3);
  assert.ok(result.profitPerSlot > result.profitPerUnit);
});

test('retainer tax reduces revenue but not crafting cost', () => {
  const free = calc.computeItem(baseItem(), { taxRate: 0 });
  const taxed = calc.computeItem(baseItem(), { taxRate: 0.1 });

  approx(taxed.totalTax, 5000);
  approx(free.totalRevenue - taxed.totalRevenue, 5000);
  approx(free.totalCraftCost, taxed.totalCraftCost);
  approx(taxed.totalProfit, free.totalProfit - 5000);
});

test('tax rate accepts fractions and forgiving percentages', () => {
  assert.equal(calc.normalizeSettings({ taxRate: 0.05 }).taxRate, 0.05);
  assert.equal(calc.normalizeSettings({ taxRate: 5 }).taxRate, 0.05);
  assert.equal(calc.normalizeSettings({ taxRate: 1 }).taxRate, 1);
  assert.equal(calc.normalizeSettings({ taxRate: 100 }).taxRate, 1);
  assert.equal(calc.normalizeSettings({ taxRate: -1 }).taxRate, 0);
  assert.equal(calc.normalizeSettings({ taxRate: 'bad' }).taxRate, 0.05);
  assert.equal(
    calc.normalizeSettings({ taxRate: 250 }).taxRate,
    1,
    'out-of-range values clamp to 100%'
  );
});

test('recommends buying when buying is more profitable', () => {
  const result = calc.computeItem(
    baseItem({
      sellPrice: 1000,
      buyPrice: 100,
      quantity: 10,
      materials: [{ qty: 1, unitPrice: 1000 }],
      crystals: [],
    }),
    { taxRate: 0.05 }
  );

  approx(result.totalProfit, -500);
  approx(result.buyProfit, 8500);
  assert.equal(result.bestAction, 'buy');
});

test('recommends skipping when both craft and buy lose money', () => {
  const result = calc.computeItem(
    baseItem({
      sellPrice: 100,
      buyPrice: 200,
      quantity: 10,
      materials: [{ qty: 1, unitPrice: 1000 }],
      crystals: [],
    }),
    { taxRate: 0.05 }
  );

  assert.equal(result.totalProfit < 0, true);
  assert.equal(result.buyProfit < 0, true);
  assert.equal(result.bestAction, 'skip');
});

test('marks a close craft-vs-buy race as a tie', () => {
  const result = calc.computeItem(
    baseItem({
      quantity: 1,
      yieldPerCraft: 1,
      sellPrice: 1000,
      buyPrice: 950,
      materials: [{ qty: 1, unitPrice: 950 }],
      crystals: [],
    }),
    { taxRate: 0 }
  );

  approx(result.totalProfit, 50);
  approx(result.buyProfit, 50);
  assert.equal(result.bestAction, 'tie');
});

test('handles a missing buy price', () => {
  const result = calc.computeItem(baseItem({ buyPrice: 0 }), { taxRate: 0.05 });
  assert.equal(result.hasBuyPrice, false);
  assert.equal(result.buyProfit, null);
  assert.equal(result.craftVsBuyDelta, null);
  assert.equal(result.bestAction, 'craft');
});

test('incomplete when quantity or sell price is zero', () => {
  assert.equal(
    calc.computeItem(baseItem({ quantity: 0 }), { taxRate: 0.05 }).bestAction,
    'incomplete'
  );
  assert.equal(
    calc.computeItem(baseItem({ sellPrice: 0 }), { taxRate: 0.05 }).bestAction,
    'incomplete'
  );
});

test('break-even sell price produces zero profit', () => {
  const result = calc.computeItem(baseItem(), { taxRate: 0.05 });
  const breakEvenItem = baseItem({ sellPrice: result.breakEvenSellPrice });
  const breakEven = calc.computeItem(breakEvenItem, { taxRate: 0.05 });
  approx(breakEven.totalProfit, 0, 1e-6);
});

test('zero-cost craft has a null margin instead of dividing by zero', () => {
  const result = calc.computeItem(
    baseItem({
      materials: [],
      crystals: [],
      sellPrice: 100,
      buyPrice: 0,
      quantity: 5,
    }),
    { taxRate: 0.05 }
  );
  assert.equal(result.totalCraftCost, 0);
  assert.equal(result.marginPercent, null);
  assert.equal(result.costPerUnit, 0);
  approx(result.totalProfit, 475);
});

test('negative and invalid numbers are clamped', () => {
  const result = calc.computeItem(
    baseItem({
      quantity: -10,
      sellPrice: -5,
      buyPrice: -1,
      materials: [{ qty: -3, unitPrice: 100 }],
      crystals: [{ qty: 1, unitPrice: -100 }],
    }),
    { taxRate: 0.05 }
  );

  assert.equal(result.quantity, 0);
  assert.equal(result.sellPrice, 0);
  assert.equal(result.hasBuyPrice, false);
  assert.equal(result.crafts, 0);
  assert.equal(result.totalCraftCost, 0);
  assert.equal(result.totalRevenue, 0);
  assert.equal(result.bestAction, 'incomplete');
});

test('yield per craft of zero is treated as one', () => {
  const result = calc.computeItem(
    baseItem({ quantity: 3, yieldPerCraft: 0 }),
    { taxRate: 0.05 }
  );
  assert.equal(result.yieldPerCraft, 1);
  assert.equal(result.crafts, 3);
});

test('computeItem does not mutate its input', () => {
  const item = baseItem();
  const snapshot = JSON.stringify(item);
  calc.computeItem(item, { taxRate: 0.05 });
  assert.equal(JSON.stringify(item), snapshot);
});

test('computeTotals aggregates items and average margin', () => {
  const a = calc.computeItem(baseItem(), { taxRate: 0.05 });
  const b = calc.computeItem(
    baseItem({
      id: 'item-b',
      quantity: 2,
      sellPrice: 1000,
      buyPrice: 0,
      materials: [{ qty: 1, unitPrice: 500 }],
      crystals: [],
    }),
    { taxRate: 0.05 }
  );
  const totals = calc.computeTotals([a, b]);

  assert.equal(totals.itemCount, 2);
  approx(totals.totalCraftCost, a.totalCraftCost + b.totalCraftCost);
  approx(totals.totalRevenue, a.totalRevenue + b.totalRevenue);
  approx(totals.totalProfit, a.totalProfit + b.totalProfit);
  approx(
    totals.averageMarginPercent,
    (totals.totalProfit / totals.totalCraftCost) * 100
  );
  assert.equal(totals.totalSlots, a.slotsUsed + b.slotsUsed);
  assert.equal(totals.profitableItems, 2);
  assert.equal(totals.craftActions, 2);
});

test('computeTotals handles an empty list', () => {
  const totals = calc.computeTotals([]);
  assert.equal(totals.itemCount, 0);
  assert.equal(totals.totalCraftCost, 0);
  assert.equal(totals.averageMarginPercent, null);
});

test('sanitizeState normalizes, clamps, and drops blank lines', () => {
  const state = calc.sanitizeState({
    settings: { taxRate: 5, currency: '  gil  ' },
    items: [
      {
        id: 'weird id!',
        name: '  Widget\u0000  ',
        quantity: '12',
        yieldPerCraft: 0,
        stackSize: 0,
        sellPrice: '1,250',
        buyPrice: -5,
        materials: [
          { name: 'Ore', qty: '3', unitPrice: '1,000' },
          { name: '', qty: 0, unitPrice: 0 },
        ],
        crystals: [{ name: '', qty: 0, unitPrice: 0 }],
        notes: 'hello',
        evil: 'ignored',
      },
    ],
  });

  assert.equal(state.version, calc.SCHEMA_VERSION);
  assert.equal(state.settings.taxRate, 0.05);
  assert.equal(state.settings.currency, 'gil');
  assert.equal(state.items.length, 1);

  const item = state.items[0];
  assert.equal(item.id, 'weirdid');
  assert.equal(item.name, 'Widget');
  assert.equal(item.quantity, 12);
  assert.equal(item.yieldPerCraft, 1);
  assert.equal(item.stackSize, 1);
  assert.equal(item.sellPrice, 1250);
  assert.equal(item.buyPrice, 0);
  assert.equal(item.materials.length, 1);
  assert.equal(item.materials[0].unitPrice, 1000);
  assert.equal(item.crystals.length, 0);
  assert.equal(item.notes, 'hello');
  assert.equal('evil' in item, false);
});

test('sanitizeState caps item count and ensures unique ids', () => {
  const items = [];
  for (let i = 0; i < calc.MAX_ITEMS + 5; i += 1) {
    items.push({ id: 'same', name: `Item ${i}` });
  }
  const state = calc.sanitizeState({ items });
  assert.equal(state.items.length, calc.MAX_ITEMS);
  const ids = new Set(state.items.map((item) => item.id));
  assert.equal(ids.size, calc.MAX_ITEMS);
});

test('sanitizeState ignores prototype-polluting input', () => {
  const state = calc.sanitizeState(
    JSON.parse('{"items":[],"__proto__":{"polluted":true}}')
  );
  assert.equal(state.items.length, 0);
  assert.equal({}.polluted, undefined);
});

test('parseImportedJson accepts valid exports', () => {
  const source = calc.defaultState();
  const text = calc.serializeState(source);
  const parsed = calc.parseImportedJson(text);
  assert.equal(parsed.items.length, source.items.length);
  assert.equal(parsed.items[0].name, source.items[0].name);
  assert.equal(parsed.settings.taxRate, source.settings.taxRate);
});

test('parseImportedJson rejects malformed input', () => {
  assert.throws(() => calc.parseImportedJson(''), /empty/i);
  assert.throws(() => calc.parseImportedJson('   '), /empty/i);
  assert.throws(() => calc.parseImportedJson('{oops'), /valid JSON/i);
  assert.throws(() => calc.parseImportedJson('[]'), /JSON object/i);
  assert.throws(() => calc.parseImportedJson('null'), /JSON object/i);
  assert.throws(() => calc.parseImportedJson('{}'), /items/i);
  assert.throws(
    () => calc.parseImportedJson('{"items": "nope"}'),
    /items/i
  );
});

test('serializeState round-trips through JSON', () => {
  const state = calc.defaultState();
  const text = calc.serializeState(state);
  const roundTrip = calc.parseImportedJson(text);
  assert.deepEqual(roundTrip, calc.sanitizeState(state));
  assert.ok(text.endsWith('\n'));
});

test('defaultState is valid and calculates without NaN', () => {
  const state = calc.defaultState();
  const result = calc.computeItem(state.items[0], state.settings);
  for (const key of [
    'totalCraftCost',
    'totalRevenue',
    'totalProfit',
    'profitPerSlot',
    'marginPercent',
  ]) {
    assert.equal(Number.isFinite(result[key]), true, `${key} should be finite`);
  }
  assert.ok(result.totalProfit > 0);
});

test('formatting helpers produce readable gil and percentages', () => {
  assert.equal(calc.formatGil(23100.4), '23,100');
  assert.equal(calc.formatGil(1234567), '1,234,567');
  assert.equal(calc.formatGil('nope'), '0');
  assert.equal(calc.formatPercent(94.6721, 1), '94.7%');
  assert.equal(calc.formatPercent(null), '\u2014');
  assert.equal(calc.formatSigned(1500), '+1,500');
  assert.equal(calc.formatSigned(-1500), '-1,500');
  assert.equal(calc.formatSigned(0), '0');
});

test('round and clamp utilities behave', () => {
  assert.equal(calc.round(1.005, 2), 1.01);
  assert.equal(calc.round(1.2345, 3), 1.235);
  assert.equal(calc.clamp(5, 0, 1), 1);
  assert.equal(calc.clamp(-5, 0, 1), 0);
  assert.equal(calc.toNumber('1,200', 0), 1200);
  assert.equal(calc.toNumber('', 7), 7);
});

test('sanitizeState can keep blank draft lines for localStorage reloads', () => {
  const raw = {
    items: [
      {
        name: 'Draft',
        materials: [
          { name: 'Ore', qty: 1, unitPrice: 10 },
          { name: '', qty: 0, unitPrice: 0 },
        ],
      },
    ],
  };
  const dropped = calc.sanitizeState(raw);
  const kept = calc.sanitizeState(raw, { keepBlankLines: true });
  assert.equal(dropped.items[0].materials.length, 1);
  assert.equal(kept.items[0].materials.length, 2);
});

test('serializeState does not mutate the source state', () => {
  const state = calc.defaultState();
  state.items[0].materials.push({ name: '', qty: 0, unitPrice: 0 });
  const snapshot = JSON.stringify(state);
  const text = calc.serializeState(state);
  assert.equal(JSON.stringify(state), snapshot);
  assert.ok(!text.includes('"name": ""'));
});

test('100% tax leaves no net sale and no break-even price', () => {
  const result = calc.computeItem(baseItem(), { taxRate: 1 });
  assert.equal(result.netSalePerUnit, 0);
  assert.equal(result.breakEvenSellPrice, null);
  assert.equal(result.bestAction, 'skip');
});

test('combined yield, stack, tax, and buy comparison stay consistent', () => {
  const result = calc.computeItem(
    baseItem({
      quantity: 9,
      yieldPerCraft: 4,
      stackSize: 5,
      sellPrice: 200,
      buyPrice: 150,
      materials: [{ qty: 1, unitPrice: 100 }],
      crystals: [{ qty: 1, unitPrice: 25 }],
    }),
    { taxRate: 0.05 }
  );

  assert.equal(result.crafts, 3);
  assert.equal(result.producedUnits, 12);
  assert.equal(result.leftoverUnits, 3);
  assert.equal(result.materialCostPerCraft, 100);
  assert.equal(result.crystalCostPerCraft, 25);
  assert.equal(result.craftCostPerCraft, 125);
  assert.equal(result.totalCraftCost, 375);
  approx(result.costPerUnit, 375 / 9);
  assert.equal(result.taxPerUnit, 10);
  assert.equal(result.netSalePerUnit, 190);
  assert.equal(result.totalRevenue, 1710);
  assert.equal(result.totalProfit, 1335);
  approx(result.marginPercent, (1335 / 375) * 100);
  assert.equal(result.slotsUsed, 2);
  approx(result.profitPerSlot, 667.5);
  assert.equal(result.buyCostTotal, 1350);
  assert.equal(result.buyProfit, 360);
  assert.equal(result.craftVsBuyDelta, 975);
  assert.equal(result.bestAction, 'craft');
});

test('craft-vs-buy delta goes negative when buying is cheaper', () => {
  const result = calc.computeItem(
    baseItem({
      quantity: 1,
      yieldPerCraft: 1,
      sellPrice: 1000,
      buyPrice: 100,
      materials: [{ qty: 1, unitPrice: 500 }],
      crystals: [],
    }),
    { taxRate: 0 }
  );

  assert.equal(result.craftVsBuyDelta, -400);
  assert.equal(result.buyProfit, 900);
  assert.equal(result.bestAction, 'buy');
});

test('sanitizeState caps material and crystal line counts', () => {
  const lines = [];
  for (let i = 0; i < calc.MAX_LINES + 5; i += 1) {
    lines.push({ name: 'Line ' + i, qty: 1, unitPrice: 1 });
  }
  const state = calc.sanitizeState({
    items: [{ name: 'Capped', materials: lines, crystals: lines.slice() }],
  });
  assert.equal(state.items[0].materials.length, calc.MAX_LINES);
  assert.equal(state.items[0].crystals.length, calc.MAX_LINES);
});

test('sanitizeState survives non-object items and bad line arrays', () => {
  const state = calc.sanitizeState({
    items: [
      null,
      42,
      'not an item',
      {
        name: 'Ok',
        materials: 'nope',
        crystals: {},
        quantity: 'bad',
      },
    ],
  });

  assert.equal(state.items.length, 4);
  assert.equal(state.items[0].name, 'Untitled item');
  assert.equal(state.items[3].name, 'Ok');
  assert.deepEqual(state.items[3].materials, []);
  assert.deepEqual(state.items[3].crystals, []);
  assert.equal(state.items[3].quantity, 0);
});

test('computeTotals counts buy and skip actions', () => {
  const buy = calc.computeItem(
    baseItem({
      sellPrice: 1000,
      buyPrice: 100,
      quantity: 1,
      materials: [{ qty: 1, unitPrice: 500 }],
      crystals: [],
    }),
    { taxRate: 0 }
  );
  const skip = calc.computeItem(
    baseItem({
      sellPrice: 10,
      buyPrice: 100,
      quantity: 1,
      materials: [{ qty: 1, unitPrice: 500 }],
      crystals: [],
    }),
    { taxRate: 0 }
  );
  const totals = calc.computeTotals([buy, skip]);
  assert.equal(totals.craftActions, 0);
  assert.equal(totals.buyActions, 1);
  assert.equal(totals.skipActions, 1);
  assert.equal(totals.profitableItems, 1);
});

test('parseImportedJson accepts whole-number tax percentages', () => {
  const parsed = calc.parseImportedJson(
    '{"settings":{"taxRate":5},"items":[]}'
  );
  assert.equal(parsed.settings.taxRate, 0.05);
});
