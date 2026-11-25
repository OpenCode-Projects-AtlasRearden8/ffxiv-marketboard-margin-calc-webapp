/*
 * FFXIV Marketboard Margin Calculator
 * Pure calculation + data-normalization module.
 *
 * Copyright (c) 2026 Asdale Dynamics, LLC
 * Released under the MIT License. See LICENSE.
 *
 * This file is a dependency-free UMD module:
 *   - In the browser it attaches `MarginCalc` to the global object.
 *   - In Node.js it is available via `require('./calc.js')`.
 *
 * All money values are in gil. Tax rates are stored as fractions
 * (0.05 === 5%). Calculations are unrounded; the UI formats for display.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MarginCalc = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SCHEMA_VERSION = 1;
  var DEFAULT_TAX_RATE = 0.05;
  var MAX_ITEMS = 200;
  var MAX_LINES = 50;
  var MAX_NAME_LENGTH = 120;
  var MAX_NOTES_LENGTH = 500;
  var RECOMMENDATION_TIE_EPSILON = 0.5;

  function toNumber(value, fallback) {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : fallback;
    }
    if (typeof value === 'string') {
      var cleaned = value.replace(/,/g, '').trim();
      if (cleaned === '') return fallback;
      var parsed = Number(cleaned);
      return Number.isFinite(parsed) ? parsed : fallback;
    }
    return fallback;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function nonNegative(value, fallback) {
    return Math.max(0, toNumber(value, fallback === undefined ? 0 : fallback));
  }

  function round(value, decimals) {
    if (!Number.isFinite(value)) return 0;
    var places = decimals === undefined ? 2 : decimals;
    var factor = Math.pow(10, places);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function sanitizeText(value, maxLength) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      value = String(value);
    }
    if (typeof value !== 'string') return '';
    var cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
    return cleaned.slice(0, maxLength);
  }

  function normalizeSettings(raw) {
    var source = raw && typeof raw === 'object' ? raw : {};
    var taxRate = toNumber(source.taxRate, DEFAULT_TAX_RATE);
    // Be forgiving with hand-edited JSON: 5 means 5%, 0.05 also means 5%.
    if (taxRate > 1 && taxRate <= 100) taxRate = taxRate / 100;
    taxRate = clamp(taxRate, 0, 1);
    var currency = sanitizeText(source.currency, 12) || 'gil';
    return { taxRate: taxRate, currency: currency };
  }

  function normalizeLine(line) {
    var source = line && typeof line === 'object' ? line : {};
    return {
      name: sanitizeText(source.name, MAX_NAME_LENGTH),
      qty: nonNegative(source.qty),
      unitPrice: nonNegative(source.unitPrice),
    };
  }

  function isBlankLine(line) {
    return !line.name && line.qty === 0 && line.unitPrice === 0;
  }

  function normalizeItem(item, index) {
    var source = item && typeof item === 'object' ? item : {};
    var safeIndex = typeof index === 'number' && index >= 0 ? Math.floor(index) : 0;
    var rawId = sanitizeText(source.id, 64).replace(/[^A-Za-z0-9_-]/g, '');
    var id = rawId || 'item-' + (safeIndex + 1);

    function normalizeLines(list) {
      if (!Array.isArray(list)) return [];
      return list.slice(0, MAX_LINES).map(normalizeLine);
    }

    return {
      id: id,
      name: sanitizeText(source.name, MAX_NAME_LENGTH) || 'Untitled item',
      quantity: nonNegative(source.quantity),
      yieldPerCraft: Math.max(1, toNumber(source.yieldPerCraft, 1)),
      stackSize: Math.max(1, Math.floor(toNumber(source.stackSize, 1))),
      sellPrice: nonNegative(source.sellPrice),
      buyPrice: nonNegative(source.buyPrice),
      materials: normalizeLines(source.materials),
      crystals: normalizeLines(source.crystals),
      notes: sanitizeText(source.notes, MAX_NOTES_LENGTH),
    };
  }

  function lineCost(lines) {
    if (!Array.isArray(lines)) return 0;
    var total = 0;
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      if (!line || typeof line !== 'object') continue;
      total += nonNegative(line.qty) * nonNegative(line.unitPrice);
    }
    return total;
  }

  function computeItem(item, options) {
    var data = normalizeItem(item, 0);
    var settings = normalizeSettings(options);
    var taxRate = settings.taxRate;

    var quantity = data.quantity;
    var yieldPerCraft = data.yieldPerCraft;
    var stackSize = data.stackSize;

    var crafts = quantity > 0 ? Math.ceil(quantity / yieldPerCraft) : 0;
    var producedUnits = crafts * yieldPerCraft;
    var leftoverUnits = Math.max(0, producedUnits - quantity);

    var materialCostPerCraft = lineCost(data.materials);
    var crystalCostPerCraft = lineCost(data.crystals);
    var craftCostPerCraft = materialCostPerCraft + crystalCostPerCraft;
    var totalCraftCost = craftCostPerCraft * crafts;
    var totalMaterialCost = materialCostPerCraft * crafts;
    var totalCrystalCost = crystalCostPerCraft * crafts;

    var costPerUnit =
      quantity > 0 ? totalCraftCost / quantity : craftCostPerCraft / yieldPerCraft;

    var sellPrice = data.sellPrice;
    var buyPrice = data.buyPrice;
    var hasBuyPrice = buyPrice > 0;

    var taxPerUnit = sellPrice * taxRate;
    var netSalePerUnit = sellPrice - taxPerUnit;
    var totalTax = taxPerUnit * quantity;
    var totalRevenue = netSalePerUnit * quantity;

    var profitPerUnit = netSalePerUnit - costPerUnit;
    var totalProfit = totalRevenue - totalCraftCost;
    var marginPercent =
      totalCraftCost > 0 ? (totalProfit / totalCraftCost) * 100 : null;

    var slotsUsed = quantity > 0 ? Math.ceil(quantity / stackSize) : 0;
    var profitPerSlot = slotsUsed > 0 ? totalProfit / slotsUsed : 0;

    var buyCostTotal = buyPrice * quantity;
    var buyProfit = hasBuyPrice ? totalRevenue - buyCostTotal : null;
    var craftVsBuyDelta = hasBuyPrice ? buyCostTotal - totalCraftCost : null;
    var breakEvenSellPrice = taxRate < 1 ? costPerUnit / (1 - taxRate) : null;

    var bestAction;
    if (quantity <= 0 || sellPrice <= 0) {
      bestAction = 'incomplete';
    } else if (!hasBuyPrice) {
      bestAction = totalProfit > 0 ? 'craft' : 'skip';
    } else if (totalProfit <= 0 && buyProfit <= 0) {
      bestAction = 'skip';
    } else if (
      Math.abs(totalProfit - buyProfit) < RECOMMENDATION_TIE_EPSILON
    ) {
      bestAction = 'tie';
    } else {
      bestAction = totalProfit > buyProfit ? 'craft' : 'buy';
    }

    return {
      id: data.id,
      name: data.name,
      notes: data.notes,
      quantity: quantity,
      yieldPerCraft: yieldPerCraft,
      stackSize: stackSize,
      crafts: crafts,
      producedUnits: producedUnits,
      leftoverUnits: leftoverUnits,
      sellPrice: sellPrice,
      buyPrice: buyPrice,
      hasBuyPrice: hasBuyPrice,
      taxRate: taxRate,
      taxPerUnit: taxPerUnit,
      netSalePerUnit: netSalePerUnit,
      materialCostPerCraft: materialCostPerCraft,
      crystalCostPerCraft: crystalCostPerCraft,
      craftCostPerCraft: craftCostPerCraft,
      costPerUnit: costPerUnit,
      totalMaterialCost: totalMaterialCost,
      totalCrystalCost: totalCrystalCost,
      totalCraftCost: totalCraftCost,
      totalTax: totalTax,
      totalRevenue: totalRevenue,
      profitPerUnit: profitPerUnit,
      totalProfit: totalProfit,
      marginPercent: marginPercent,
      slotsUsed: slotsUsed,
      profitPerSlot: profitPerSlot,
      buyCostTotal: buyCostTotal,
      buyProfit: buyProfit,
      craftVsBuyDelta: craftVsBuyDelta,
      breakEvenSellPrice: breakEvenSellPrice,
      bestAction: bestAction,
    };
  }

  function computeTotals(results) {
    var list = Array.isArray(results) ? results : [];
    var totals = {
      itemCount: list.length,
      totalMaterialCost: 0,
      totalCrystalCost: 0,
      totalCraftCost: 0,
      totalTax: 0,
      totalRevenue: 0,
      totalProfit: 0,
      totalSlots: 0,
      profitableItems: 0,
      craftActions: 0,
      buyActions: 0,
      skipActions: 0,
      averageMarginPercent: null,
    };

    for (var i = 0; i < list.length; i += 1) {
      var row = list[i];
      if (!row || typeof row !== 'object') continue;
      totals.totalMaterialCost += toNumber(row.totalMaterialCost, 0);
      totals.totalCrystalCost += toNumber(row.totalCrystalCost, 0);
      totals.totalCraftCost += toNumber(row.totalCraftCost, 0);
      totals.totalTax += toNumber(row.totalTax, 0);
      totals.totalRevenue += toNumber(row.totalRevenue, 0);
      totals.totalProfit += toNumber(row.totalProfit, 0);
      totals.totalSlots += toNumber(row.slotsUsed, 0);
      if (toNumber(row.totalProfit, 0) > 0) totals.profitableItems += 1;
      if (row.bestAction === 'craft') totals.craftActions += 1;
      else if (row.bestAction === 'buy') totals.buyActions += 1;
      else if (row.bestAction === 'skip') totals.skipActions += 1;
    }

    totals.averageMarginPercent =
      totals.totalCraftCost > 0
        ? (totals.totalProfit / totals.totalCraftCost) * 100
        : null;

    return totals;
  }

  function sanitizeState(raw, options) {
    var source =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    var keepBlankLines = Boolean(options && options.keepBlankLines);
    var settings = normalizeSettings(source.settings);
    var items = [];

    if (Array.isArray(source.items)) {
      items = source.items.slice(0, MAX_ITEMS).map(function (item, index) {
        var normalized = normalizeItem(item, index);
        if (!keepBlankLines) {
          normalized.materials = normalized.materials.filter(function (line) {
            return !isBlankLine(line);
          });
          normalized.crystals = normalized.crystals.filter(function (line) {
            return !isBlankLine(line);
          });
        }
        return normalized;
      });
    }

    var seen = Object.create(null);
    items = items.map(function (item, index) {
      var id = item.id;
      if (seen[id]) {
        var suffix = index + 1;
        while (seen['item-' + suffix]) suffix += 1;
        id = 'item-' + suffix;
      }
      seen[id] = true;
      item.id = id;
      return item;
    });

    return {
      version: SCHEMA_VERSION,
      settings: settings,
      items: items,
    };
  }

  function parseImportedJson(text) {
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('Import file is empty.');
    }
    var raw;
    try {
      raw = JSON.parse(text);
    } catch (error) {
      throw new Error('Import is not valid JSON.');
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('Import must be a JSON object.');
    }
    if (!Array.isArray(raw.items)) {
      throw new Error('Import must include an "items" array.');
    }
    return sanitizeState(raw);
  }

  function serializeState(state) {
    var clean = sanitizeState(state);
    return JSON.stringify(clean, null, 2) + '\n';
  }

  function defaultState() {
    return {
      version: SCHEMA_VERSION,
      settings: {
        taxRate: DEFAULT_TAX_RATE,
        currency: 'gil',
      },
      items: [
        {
          id: 'item-example',
          name: 'Example Item',
          quantity: 10,
          yieldPerCraft: 1,
          stackSize: 1,
          sellPrice: 5000,
          buyPrice: 4200,
          materials: [
            { name: 'Example Material', qty: 3, unitPrice: 800 },
          ],
          crystals: [{ name: 'Fire Shard', qty: 2, unitPrice: 20 }],
          notes: 'Sample row - replace it with your own craft.',
        },
      ],
    };
  }

  function formatGil(value) {
    var number = toNumber(value, 0);
    return Math.round(number).toLocaleString('en-US');
  }

  function formatPercent(value, decimals) {
    if (value === null || value === undefined) return '\u2014';
    var number = Number(value);
    if (!Number.isFinite(number)) return '\u2014';
    var places = decimals === undefined ? 1 : decimals;
    return number.toFixed(places) + '%';
  }

  function formatSigned(value) {
    var number = toNumber(value, 0);
    var sign = number > 0 ? '+' : '';
    return sign + formatGil(number);
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    DEFAULT_TAX_RATE: DEFAULT_TAX_RATE,
    MAX_ITEMS: MAX_ITEMS,
    MAX_LINES: MAX_LINES,
    toNumber: toNumber,
    clamp: clamp,
    round: round,
    lineCost: lineCost,
    normalizeLine: normalizeLine,
    normalizeItem: normalizeItem,
    normalizeSettings: normalizeSettings,
    computeItem: computeItem,
    computeTotals: computeTotals,
    sanitizeState: sanitizeState,
    parseImportedJson: parseImportedJson,
    serializeState: serializeState,
    defaultState: defaultState,
    formatGil: formatGil,
    formatPercent: formatPercent,
    formatSigned: formatSigned,
  };
});
