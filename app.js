/*
 * FFXIV Marketboard Margin Calculator - UI layer
 * Copyright (c) 2026 Asdale Dynamics, LLC
 * Released under the MIT License. See LICENSE.
 */
(function () {
  'use strict';

  var calc = window.MarginCalc;
  var STORAGE_KEY = 'ffxiv-mb-margin-calc:v1';
  var SAVE_DELAY_MS = 300;

  if (!calc) {
    document.body.insertAdjacentHTML(
      'afterbegin',
      '<p class="boot-error">Calculation module failed to load. Please refresh the page.</p>'
    );
    return;
  }

  var els = {
    taxInput: document.getElementById('tax-input'),
    addItemBtn: document.getElementById('add-item-btn'),
    importBtn: document.getElementById('import-btn'),
    exportBtn: document.getElementById('export-btn'),
    clearBtn: document.getElementById('clear-btn'),
    fileInput: document.getElementById('file-input'),
    saveStatus: document.getElementById('save-status'),
    summary: document.getElementById('summary'),
    itemCount: document.getElementById('item-count'),
    items: document.getElementById('items'),
  };

  var state = null;
  var storageAvailable = true;
  var saveTimer = null;
  var idCounter = 0;

  /* ---------- Small helpers ---------- */

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function nonNeg(value) {
    return Math.max(0, calc.toNumber(value, 0));
  }

  function countLabel(count) {
    return count + (count === 1 ? ' item' : ' items');
  }

  function toneFor(value) {
    if (value === null || value === undefined) return 'tone-neutral';
    var number = Number(value);
    if (!Number.isFinite(number)) return 'tone-neutral';
    if (number > 0) return 'tone-good';
    if (number < 0) return 'tone-bad';
    return 'tone-neutral';
  }

  function setStatus(message, tone) {
    els.saveStatus.textContent = message;
    els.saveStatus.classList.toggle('is-error', tone === 'error');
    els.saveStatus.classList.toggle('is-good', tone === 'good');
  }

  function makeId() {
    var id;
    do {
      idCounter += 1;
      id = 'item-' + Date.now().toString(36) + '-' + idCounter;
    } while (
      state.items.some(function (item) {
        return item.id === id;
      })
    );
    return id;
  }

  function findItem(itemId) {
    for (var i = 0; i < state.items.length; i += 1) {
      if (state.items[i].id === itemId) return state.items[i];
    }
    return null;
  }

  function getCard(itemId) {
    var cards = els.items.children;
    for (var i = 0; i < cards.length; i += 1) {
      if (cards[i].dataset && cards[i].dataset.itemId === itemId) {
        return cards[i];
      }
    }
    return null;
  }

  /* ---------- Persistence ---------- */

  function loadState() {
    var loaded = false;
    var raw = null;

    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      storageAvailable = false;
    }

    if (storageAvailable && raw) {
      try {
        var parsed = JSON.parse(raw);
        return {
          state: calc.sanitizeState(parsed, { keepBlankLines: true }),
          loaded: true,
        };
      } catch (error) {
        loaded = false;
      }
    }

    return { state: calc.defaultState(), loaded: loaded };
  }

  function persistNow() {
    if (!storageAvailable) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      storageAvailable = false;
      setStatus(
        'Local save unavailable; changes are not being saved in this browser.',
        'error'
      );
    }
  }

  function scheduleSave() {
    if (!storageAvailable) return;
    if (saveTimer) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(function () {
      saveTimer = null;
      persistNow();
    }, SAVE_DELAY_MS);
  }

  /* ---------- State updates ---------- */

  function blankItem() {
    return {
      id: makeId(),
      name: 'New item',
      quantity: 1,
      yieldPerCraft: 1,
      stackSize: 1,
      sellPrice: 0,
      buyPrice: 0,
      materials: [{ name: '', qty: 1, unitPrice: 0 }],
      crystals: [],
      notes: '',
    };
  }

  function applyItemField(item, field, rawValue) {
    switch (field) {
      case 'name':
        item.name = String(rawValue).slice(0, 120);
        break;
      case 'notes':
        item.notes = String(rawValue).slice(0, 500);
        break;
      case 'quantity':
        item.quantity = nonNeg(rawValue);
        break;
      case 'yieldPerCraft':
        item.yieldPerCraft = Math.max(1, Math.floor(nonNeg(rawValue)));
        break;
      case 'stackSize':
        item.stackSize = Math.max(1, Math.floor(nonNeg(rawValue)));
        break;
      case 'sellPrice':
        item.sellPrice = nonNeg(rawValue);
        break;
      case 'buyPrice':
        item.buyPrice = nonNeg(rawValue);
        break;
      default:
        break;
    }
  }

  function applyLineField(line, field, rawValue) {
    if (field === 'name') {
      line.name = String(rawValue).slice(0, 120);
    } else if (field === 'qty') {
      line.qty = nonNeg(rawValue);
    } else if (field === 'unitPrice') {
      line.unitPrice = nonNeg(rawValue);
    }
  }

  function addItem() {
    if (state.items.length >= calc.MAX_ITEMS) {
      setStatus(
        'Item limit reached (' + calc.MAX_ITEMS + '). Remove one first.',
        'error'
      );
      return;
    }
    var item = blankItem();
    state.items.push(item);
    render();
    var card = getCard(item.id);
    if (card) {
      var nameInput = card.querySelector('.item-name');
      if (nameInput) {
        nameInput.focus();
        nameInput.select();
      }
    }
    scheduleSave();
  }

  function removeItem(itemId) {
    state.items = state.items.filter(function (item) {
      return item.id !== itemId;
    });
    render();
    scheduleSave();
  }

  function duplicateItem(itemId) {
    var source = findItem(itemId);
    if (!source) return;
    if (state.items.length >= calc.MAX_ITEMS) {
      setStatus(
        'Item limit reached (' + calc.MAX_ITEMS + '). Remove one first.',
        'error'
      );
      return;
    }
    var copy = JSON.parse(JSON.stringify(source));
    copy.id = makeId();
    copy.name = (source.name + ' (copy)').slice(0, 120);
    var index = state.items.indexOf(source);
    state.items.splice(index + 1, 0, copy);
    render();
    scheduleSave();
  }

  function addLine(itemId, group) {
    var item = findItem(itemId);
    if (!item || !Array.isArray(item[group])) return;
    if (item[group].length >= calc.MAX_LINES) {
      setStatus('Line limit reached (' + calc.MAX_LINES + ').', 'error');
      return;
    }
    item[group].push({ name: '', qty: 1, unitPrice: 0 });
    render();
    var card = getCard(itemId);
    if (card) {
      var groupEl = card.querySelector('[data-group="' + group + '"]');
      if (groupEl) {
        var rows = groupEl.querySelectorAll('.line-row');
        var lastRow = rows[rows.length - 1];
        if (lastRow) {
          var nameInput = lastRow.querySelector('[data-line-field="name"]');
          if (nameInput) nameInput.focus();
        }
      }
    }
    scheduleSave();
  }

  function removeLine(itemId, group, index) {
    var item = findItem(itemId);
    if (!item || !Array.isArray(item[group])) return;
    if (!item[group][index]) return;
    item[group].splice(index, 1);
    render();
    scheduleSave();
  }

  function clearAll() {
    if (!state.items.length) {
      setStatus('Nothing to clear.');
      return;
    }
    var ok = window.confirm(
      'Remove all ' +
        state.items.length +
        ' item(s) from this browser? Export a JSON backup first if you need one.'
    );
    if (!ok) return;
    state.items = [];
    render();
    persistNow();
    setStatus('All items cleared.', 'good');
  }

  function restoreSample() {
    var ok = window.confirm(
      'Replace the current items with the sample data? Export a backup first if you need one.'
    );
    if (!ok) return;
    state = calc.defaultState();
    render();
    persistNow();
    setStatus('Sample data restored.', 'good');
  }

  /* ---------- Import / export ---------- */

  function exportJson() {
    try {
      var text = calc.serializeState(state);
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      var stamp = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = 'ffxiv-margin-' + stamp + '.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1500);
      setStatus('Exported JSON file.', 'good');
    } catch (error) {
      setStatus('Export failed: ' + error.message, 'error');
    }
  }

  function handleFile(event) {
    var input = event.target;
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setStatus('Import failed: file is larger than 2 MB.', 'error');
      return;
    }

    if (
      state.items.length > 0 &&
      !window.confirm(
        'Importing will replace the ' +
          state.items.length +
          ' item(s) currently in this browser. Continue?'
      )
    ) {
      return;
    }

    file
      .text()
      .then(function (text) {
        var imported = calc.parseImportedJson(text);
        state = imported;
        render();
        persistNow();
        setStatus(
          'Imported ' + countLabel(state.items.length) + ' from JSON.',
          'good'
        );
      })
      .catch(function (error) {
        setStatus('Import failed: ' + error.message, 'error');
      });
  }

  /* ---------- Builders ---------- */

  function buildNumberField(labelText, field, value, options) {
    var opts = options || {};
    var label = make('label', 'field');
    label.appendChild(make('span', 'field-label', labelText));
    var input = document.createElement('input');
    input.type = 'number';
    input.min = String(opts.min === undefined ? 0 : opts.min);
    input.step = String(opts.step === undefined ? 1 : opts.step);
    input.inputMode = 'decimal';
    input.dataset.field = field;
    input.value = value;
    if (opts.placeholder) input.placeholder = opts.placeholder;
    label.appendChild(input);
    return label;
  }

  function buildLineRow(group, index, line) {
    var row = make('div', 'line-row');

    var name = document.createElement('input');
    name.type = 'text';
    name.dataset.lineField = 'name';
    name.dataset.lineIndex = String(index);
    name.value = line.name || '';
    name.placeholder = group === 'materials' ? 'Material name' : 'Crystal name';
    name.setAttribute(
      'aria-label',
      (group === 'materials' ? 'Material' : 'Crystal') + ' name'
    );

    var qty = document.createElement('input');
    qty.type = 'number';
    qty.min = '0';
    qty.step = '1';
    qty.inputMode = 'decimal';
    qty.dataset.lineField = 'qty';
    qty.dataset.lineIndex = String(index);
    qty.value = line.qty ? String(line.qty) : '';
    qty.placeholder = 'Qty';
    qty.setAttribute(
      'aria-label',
      (group === 'materials' ? 'Material' : 'Crystal') + ' quantity'
    );

    var price = document.createElement('input');
    price.type = 'number';
    price.min = '0';
    price.step = '1';
    price.inputMode = 'decimal';
    price.dataset.lineField = 'unitPrice';
    price.dataset.lineIndex = String(index);
    price.value = line.unitPrice ? String(line.unitPrice) : '';
    price.placeholder = 'Price';
    price.setAttribute(
      'aria-label',
      (group === 'materials' ? 'Material' : 'Crystal') + ' unit price in gil'
    );

    var total = make(
      'span',
      'line-total',
      calc.formatGil(nonNeg(line.qty) * nonNeg(line.unitPrice))
    );
    total.dataset.lineTotal = String(index);

    var remove = make('button', 'icon-btn', '\u00d7');
    remove.type = 'button';
    remove.dataset.action = 'remove-line';
    remove.dataset.group = group;
    remove.dataset.lineIndex = String(index);
    remove.setAttribute(
      'aria-label',
      'Remove ' + (group === 'materials' ? 'material' : 'crystal') + ' line'
    );

    row.appendChild(name);
    row.appendChild(qty);
    row.appendChild(price);
    row.appendChild(total);
    row.appendChild(remove);
    return row;
  }

  function buildLineGroup(group, title, lines) {
    var section = make('section', 'line-group');
    section.dataset.group = group;

    var head = make('div', 'group-head');
    head.appendChild(make('h3', null, title));
    var addBtn = make('button', 'btn btn-mini', '+ Add');
    addBtn.type = 'button';
    addBtn.dataset.action = 'add-line';
    addBtn.dataset.group = group;
    addBtn.setAttribute('aria-label', 'Add ' + title.toLowerCase() + ' line');
    head.appendChild(addBtn);
    section.appendChild(head);

    var table = make('div', 'line-table');
    var labels = make('div', 'line-labels');
    ['Name', 'Qty', 'Unit price', 'Per craft', ''].forEach(function (label) {
      labels.appendChild(make('span', null, label));
    });
    table.appendChild(labels);

    if (!lines.length) {
      table.appendChild(
        make(
          'p',
          'line-empty',
          'No ' + title.toLowerCase() + ' yet. Add a line if this craft needs them.'
        )
      );
    } else {
      lines.forEach(function (line, index) {
        table.appendChild(buildLineRow(group, index, line));
      });
    }

    section.appendChild(table);
    return section;
  }

  function addStat(dl, label, value, tone) {
    var item = make('div', 'stat');
    item.appendChild(make('dt', null, label));
    item.appendChild(make('dd', tone || null, value));
    dl.appendChild(item);
  }

  function verdictLabel(action) {
    var labels = {
      craft: 'Craft it',
      buy: 'Buy it',
      skip: 'Skip it',
      tie: 'Craft or buy',
      incomplete: 'Needs prices',
    };
    return labels[action] || 'Needs prices';
  }

  function verdictText(result) {
    if (result.bestAction !== 'incomplete') {
      return verdictLabel(result.bestAction);
    }
    if (result.quantity <= 0) return 'Add quantity';
    if (result.sellPrice <= 0) return 'Add sell price';
    return verdictLabel('incomplete');
  }

  function batchText(result) {
    if (result.quantity <= 0) {
      return 'Enter a quantity to see batch totals.';
    }
    if (result.sellPrice <= 0) {
      return 'Enter a marketboard sell price to estimate profit.';
    }

    var text =
      result.crafts +
      ' craft' +
      (result.crafts === 1 ? '' : 's') +
      ' \u00b7 ' +
      result.producedUnits +
      ' produced \u00b7 ' +
      result.leftoverUnits +
      ' leftover \u00b7 ' +
      'Craft total ' +
      calc.formatGil(result.totalCraftCost) +
      ' \u00b7 Revenue ' +
      calc.formatGil(result.totalRevenue) +
      ' \u00b7 Profit ' +
      calc.formatSigned(result.totalProfit) +
      ' (' +
      calc.formatPercent(result.marginPercent) +
      ')';

    if (result.hasBuyPrice) {
      text +=
        ' \u00b7 Buy total ' +
        calc.formatGil(result.buyCostTotal) +
        ' \u00b7 Buy profit ' +
        calc.formatSigned(result.buyProfit);
    } else {
      text += ' \u00b7 Add a buy price to compare.';
    }
    return text;
  }

  function buildResults(result) {
    var wrap = make('div', 'item-results action-' + result.bestAction);

    var top = make('div', 'result-top');
    top.appendChild(
      make(
        'span',
        'verdict verdict-' + result.bestAction,
        verdictText(result)
      )
    );

    var profit = make('span', 'result-profit');
    profit.appendChild(document.createTextNode('Profit / unit '));
    profit.appendChild(
      make(
        'strong',
        toneFor(result.profitPerUnit),
        calc.formatSigned(result.profitPerUnit)
      )
    );
    top.appendChild(profit);
    wrap.appendChild(top);

    var stats = document.createElement('dl');
    stats.className = 'stat-grid';
    addStat(stats, 'Craft cost / unit', calc.formatGil(result.costPerUnit));
    addStat(stats, 'Net sale / unit', calc.formatGil(result.netSalePerUnit));
    addStat(
      stats,
      'Profit / unit',
      calc.formatSigned(result.profitPerUnit),
      toneFor(result.profitPerUnit)
    );
    addStat(
      stats,
      'Margin',
      calc.formatPercent(result.marginPercent),
      toneFor(result.marginPercent)
    );
    addStat(
      stats,
      'Profit / slot',
      calc.formatSigned(result.profitPerSlot),
      toneFor(result.profitPerSlot)
    );
    addStat(stats, 'Slots used', String(result.slotsUsed));
    addStat(stats, 'Tax / unit', calc.formatGil(result.taxPerUnit));
    addStat(
      stats,
      'Break-even sell',
      result.breakEvenSellPrice === null
        ? '\u2014'
        : calc.formatGil(result.breakEvenSellPrice)
    );
    addStat(
      stats,
      'Buy profit',
      result.hasBuyPrice ? calc.formatSigned(result.buyProfit) : '\u2014',
      result.hasBuyPrice ? toneFor(result.buyProfit) : 'tone-neutral'
    );
    wrap.appendChild(stats);

    wrap.appendChild(make('p', 'batch-line', batchText(result)));
    if (result.leftoverUnits > 0) {
      wrap.appendChild(
        make(
          'p',
          'leftover-note',
          'Craft cost includes ' +
            result.leftoverUnits +
            ' leftover unit' +
            (result.leftoverUnits === 1 ? '' : 's') +
            '. They are not counted as sold, so profit is conservative.'
        )
      );
    }
    return wrap;
  }

  function buildItemCard(item) {
    var result = calc.computeItem(item, state.settings);
    var card = make('article', 'item-card');
    card.dataset.itemId = item.id;

    var head = make('div', 'item-head');
    var nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'item-name';
    nameInput.dataset.field = 'name';
    nameInput.value = item.name;
    nameInput.placeholder = 'Item name';
    nameInput.setAttribute('aria-label', 'Item name');
    head.appendChild(nameInput);

    var actions = make('div', 'item-actions');
    var duplicate = make('button', 'btn btn-mini', 'Duplicate');
    duplicate.type = 'button';
    duplicate.dataset.action = 'duplicate-item';
    duplicate.setAttribute('aria-label', 'Duplicate ' + item.name);
    var remove = make('button', 'btn btn-mini btn-quiet', 'Remove');
    remove.type = 'button';
    remove.dataset.action = 'remove-item';
    remove.setAttribute('aria-label', 'Remove ' + item.name);
    actions.appendChild(duplicate);
    actions.appendChild(remove);
    head.appendChild(actions);
    card.appendChild(head);

    var inputs = make('div', 'item-inputs');
    inputs.appendChild(
      buildNumberField('Qty to sell', 'quantity', String(item.quantity), {
        min: 0,
        step: 1,
      })
    );
    inputs.appendChild(
      buildNumberField(
        'Yield / craft',
        'yieldPerCraft',
        String(item.yieldPerCraft),
        { min: 1, step: 1 }
      )
    );
    inputs.appendChild(
      buildNumberField('Stack / slot', 'stackSize', String(item.stackSize), {
        min: 1,
        step: 1,
      })
    );
    inputs.appendChild(
      buildNumberField(
        'Sell price ea.',
        'sellPrice',
        item.sellPrice ? String(item.sellPrice) : '',
        { min: 0, step: 1, placeholder: '0' }
      )
    );
    inputs.appendChild(
      buildNumberField(
        'Buy price ea. (optional)',
        'buyPrice',
        item.buyPrice ? String(item.buyPrice) : '',
        { min: 0, step: 1, placeholder: 'optional' }
      )
    );
    card.appendChild(inputs);

    var lines = make('div', 'lines');
    lines.appendChild(buildLineGroup('materials', 'Materials', item.materials));
    lines.appendChild(buildLineGroup('crystals', 'Crystals', item.crystals));
    card.appendChild(lines);

    card.appendChild(buildResults(result));

    var notes = make('label', 'item-notes');
    notes.appendChild(make('span', 'field-label', 'Notes (optional)'));
    var notesInput = document.createElement('input');
    notesInput.type = 'text';
    notesInput.dataset.field = 'notes';
    notesInput.value = item.notes || '';
    notesInput.placeholder = 'Vendor price, craft time, or a reminder';
    notes.appendChild(notesInput);
    card.appendChild(notes);

    return card;
  }

  function buildEmptyState() {
    var wrap = make('div', 'empty-state');
    wrap.appendChild(make('h3', null, 'No items yet'));
    wrap.appendChild(
      make(
        'p',
        null,
        'Add an item to compare what it costs to craft with what it costs to buy, after retainer tax and crystal costs.'
      )
    );
    var actions = make('div', 'empty-actions');
    var add = make('button', 'btn btn-primary', '+ Add item');
    add.type = 'button';
    add.dataset.action = 'add-item';
    var sample = make('button', 'btn', 'Restore sample');
    sample.type = 'button';
    sample.dataset.action = 'restore-sample';
    actions.appendChild(add);
    actions.appendChild(sample);
    wrap.appendChild(actions);
    return wrap;
  }

  function buildSummaryCard(label, value, sub, tone) {
    var card = make('div', 'summary-card');
    card.appendChild(make('span', 'summary-label', label));
    card.appendChild(make('span', 'summary-value ' + tone, value));
    card.appendChild(make('span', 'summary-sub', sub));
    return card;
  }

  /* ---------- Refresh ---------- */

  function updateLineTotals(card, item) {
    var totals = card.querySelectorAll('[data-line-total]');
    for (var i = 0; i < totals.length; i += 1) {
      var span = totals[i];
      var groupEl = span.closest('[data-group]');
      if (!groupEl) continue;
      var group = groupEl.dataset.group;
      var index = Number(span.dataset.lineTotal);
      var line = item[group] && item[group][index];
      span.textContent = calc.formatGil(
        line ? nonNeg(line.qty) * nonNeg(line.unitPrice) : 0
      );
    }
  }

  function refreshCard(card, item) {
    var old = card.querySelector('.item-results');
    if (old) {
      old.replaceWith(buildResults(calc.computeItem(item, state.settings)));
    }
    updateLineTotals(card, item);

    var duplicate = card.querySelector('[data-action="duplicate-item"]');
    if (duplicate) duplicate.setAttribute('aria-label', 'Duplicate ' + item.name);
    var remove = card.querySelector('[data-action="remove-item"]');
    if (remove) remove.setAttribute('aria-label', 'Remove ' + item.name);
  }

  function refreshAllCards() {
    var cards = els.items.children;
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      if (!card.dataset || !card.dataset.itemId) continue;
      var item = findItem(card.dataset.itemId);
      if (item) refreshCard(card, item);
    }
  }

  function refreshSummary() {
    var results = state.items.map(function (item) {
      return calc.computeItem(item, state.settings);
    });
    var totals = calc.computeTotals(results);

    els.summary.innerHTML = '';
    els.summary.appendChild(
      buildSummaryCard(
        'Net revenue',
        calc.formatGil(totals.totalRevenue),
        'after retainer tax',
        'tone-neutral'
      )
    );
    els.summary.appendChild(
      buildSummaryCard(
        'Craft cost',
        calc.formatGil(totals.totalCraftCost),
        'materials ' +
          calc.formatGil(totals.totalMaterialCost) +
          ' + crystals ' +
          calc.formatGil(totals.totalCrystalCost),
        'tone-neutral'
      )
    );
    els.summary.appendChild(
      buildSummaryCard(
        'Total profit',
        calc.formatSigned(totals.totalProfit),
        totals.profitableItems + ' of ' + totals.itemCount + ' profitable',
        toneFor(totals.totalProfit)
      )
    );
    els.summary.appendChild(
      buildSummaryCard(
        'Average margin',
        calc.formatPercent(totals.averageMarginPercent),
        'profit \u00f7 craft cost',
        toneFor(totals.averageMarginPercent)
      )
    );
    els.summary.appendChild(
      buildSummaryCard(
        'Slots used',
        String(totals.totalSlots),
        'marketboard listings',
        'tone-neutral'
      )
    );
    els.summary.appendChild(
      buildSummaryCard(
        'Tax paid',
        calc.formatGil(totals.totalTax),
        'estimated retainer tax',
        'tone-neutral'
      )
    );

    els.itemCount.textContent = countLabel(state.items.length);
  }

  function updateTaxInput() {
    var percent = Math.round(state.settings.taxRate * 100 * 100) / 100;
    els.taxInput.value = String(percent);
  }

  function render() {
    els.items.innerHTML = '';
    if (!state.items.length) {
      els.items.appendChild(buildEmptyState());
    } else {
      state.items.forEach(function (item) {
        els.items.appendChild(buildItemCard(item));
      });
    }
    updateTaxInput();
    refreshSummary();
  }

  /* ---------- Events ---------- */

  els.taxInput.addEventListener('input', function () {
    var percent = Math.min(100, Math.max(0, calc.toNumber(els.taxInput.value, 0)));
    state.settings.taxRate = percent / 100;
    refreshAllCards();
    refreshSummary();
    scheduleSave();
  });

  els.taxInput.addEventListener('focusout', function () {
    var percent = Math.min(100, Math.max(0, calc.toNumber(els.taxInput.value, 0)));
    percent = Math.round(percent * 100) / 100;
    state.settings.taxRate = percent / 100;
    els.taxInput.value = String(percent);
    refreshAllCards();
    refreshSummary();
    scheduleSave();
  });

  els.items.addEventListener('input', function (event) {
    var target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    var card = target.closest('.item-card');
    if (!card) return;
    var item = findItem(card.dataset.itemId);
    if (!item) return;

    if (target.dataset.field) {
      applyItemField(item, target.dataset.field, target.value);
      refreshCard(card, item);
      refreshSummary();
      scheduleSave();
      return;
    }

    var lineField = target.dataset.lineField;
    if (lineField) {
      var groupEl = target.closest('[data-group]');
      if (!groupEl) return;
      var group = groupEl.dataset.group;
      var index = Number(target.dataset.lineIndex);
      var line = item[group] && item[group][index];
      if (!line) return;
      applyLineField(line, lineField, target.value);
      refreshCard(card, item);
      refreshSummary();
      scheduleSave();
    }
  });

  els.items.addEventListener('focusout', function (event) {
    var target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    var card = target.closest('.item-card');
    if (!card) return;
    var item = findItem(card.dataset.itemId);
    if (!item) return;

    var field = target.dataset.field;
    if (field) {
      if (
        field !== 'quantity' &&
        field !== 'yieldPerCraft' &&
        field !== 'stackSize' &&
        field !== 'sellPrice' &&
        field !== 'buyPrice'
      ) {
        return;
      }
      applyItemField(item, field, target.value);
      var display =
        item[field] > 0 || field === 'quantity' ? String(item[field]) : '';
      if (target.value !== display) {
        target.value = display;
        refreshCard(card, item);
        refreshSummary();
        scheduleSave();
      }
      return;
    }

    var lineField = target.dataset.lineField;
    if (lineField !== 'qty' && lineField !== 'unitPrice') return;
    var groupEl = target.closest('[data-group]');
    if (!groupEl) return;
    var line = item[groupEl.dataset.group];
    line = line && line[Number(target.dataset.lineIndex)];
    if (!line) return;
    applyLineField(line, lineField, target.value);
    var lineDisplay = line[lineField] > 0 ? String(line[lineField]) : '';
    if (target.value !== lineDisplay) {
      target.value = lineDisplay;
      refreshCard(card, item);
      refreshSummary();
      scheduleSave();
    }
  });

  els.items.addEventListener('click', function (event) {
    var button = event.target.closest('button[data-action]');
    if (!button) return;
    var card = button.closest('.item-card');
    var item = card ? findItem(card.dataset.itemId) : null;
    if (!item) return;

    var action = button.dataset.action;
    if (action === 'remove-item') removeItem(item.id);
    else if (action === 'duplicate-item') duplicateItem(item.id);
    else if (action === 'add-line') addLine(item.id, button.dataset.group);
    else if (action === 'remove-line') {
      removeLine(item.id, button.dataset.group, Number(button.dataset.lineIndex));
    }
  });

  document.addEventListener('click', function (event) {
    var button = event.target.closest('button[data-action]');
    if (!button) return;
    if (button.dataset.action === 'add-item') addItem();
    else if (button.dataset.action === 'restore-sample') restoreSample();
  });

  els.addItemBtn.addEventListener('click', addItem);
  els.importBtn.addEventListener('click', function () {
    els.fileInput.click();
  });
  els.fileInput.addEventListener('change', handleFile);
  els.exportBtn.addEventListener('click', exportJson);
  els.clearBtn.addEventListener('click', clearAll);

  window.addEventListener('pagehide', function () {
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
      persistNow();
    }
  });

  /* ---------- Boot ---------- */

  var loadedState = loadState();
  state = loadedState.state;
  render();

  if (!storageAvailable) {
    setStatus(
      'Local storage is unavailable; changes will not persist after you close this tab.',
      'error'
    );
  } else if (loadedState.loaded) {
    setStatus('Loaded saved data from this browser.');
  } else {
    setStatus('Data stays in this browser. Changes save automatically.');
  }
})();
