'use strict';

const panelCSS = require('./panel.css');
const { DEFAULT_OUTPUT, PRESETS, normalizeCell } = require('./format');
const { matrixToCSV, matrixToTSV, matrixToXLSX, downloadFile, copyToClipboard } = require('./export');

function createPanel(anchorEl, matrix, detectedLocale) {
  // --- State ---
  let outputSettings = { ...DEFAULT_OUTPUT };
  let inputLocale = detectedLocale;
  let currentTab = 'preview';
  let destroyed = false;

  // Load persisted output settings
  chrome.storage.sync.get(['tfOutputSettings'], (result) => {
    if (destroyed) return; // panel was closed before storage resolved
    if (result.tfOutputSettings) {
      outputSettings = { ...outputSettings, ...result.tfOutputSettings };
      render();
    }
  });

  // --- Host + Shadow DOM ---
  const host = document.createElement('div');
  host.id = 'tf-host';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = panelCSS;
  shadow.appendChild(style);

  const panelEl = document.createElement('div');
  panelEl.className = 'tf-panel';
  shadow.appendChild(panelEl);

  document.body.insertAdjacentElement('beforeend', host);

  // --- Render ---
  function render() {
    panelEl.innerHTML = '';
    panelEl.appendChild(renderHeader());
    panelEl.appendChild(renderTabs());
    const body = document.createElement('div');
    body.className = 'tf-body';
    if (currentTab === 'preview') body.appendChild(renderPreviewTab());
    else if (currentTab === 'format') body.appendChild(renderFormatTab());
    else body.appendChild(renderExportTab());
    panelEl.appendChild(body);
    // Re-clamp position now that the panel's real height is known
    positionPanel(host, anchorEl);
  }

  function renderHeader() {
    const header = document.createElement('div');
    header.className = 'tf-header';

    const title = document.createElement('div');
    title.className = 'tf-title';
    title.textContent = 'Export Table ';

    const cols = matrix[0] ? matrix[0].length : 0;
    const rows = Math.max(0, matrix.length - 1);
    const meta = document.createElement('span');
    meta.className = 'tf-meta';
    meta.textContent = `${rows}×${cols}`;
    title.appendChild(meta);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'tf-close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', destroy);

    header.appendChild(title);
    header.appendChild(closeBtn);
    return header;
  }

  function renderTabs() {
    const tabBar = document.createElement('div');
    tabBar.className = 'tf-tabs';
    [['preview', 'Preview'], ['format', 'Format'], ['export', 'Export']].forEach(([key, label]) => {
      const tab = document.createElement('div');
      tab.className = 'tf-tab' + (currentTab === key ? ' active' : '');
      tab.textContent = label;
      tab.addEventListener('click', () => switchTab(key));
      tabBar.appendChild(tab);
    });
    return tabBar;
  }

  function renderPreviewTab() {
    const frag = document.createDocumentFragment();

    // Mini preview table (first 3 rows of matrix)
    const wrapDiv = document.createElement('div');
    wrapDiv.className = 'tf-preview-wrap';
    const tbl = document.createElement('table');
    const preview = matrix.slice(0, 3);
    preview.forEach((rowData, i) => {
      const tr = document.createElement('tr');
      rowData.forEach(cell => {
        const el = document.createElement(i === 0 ? 'th' : 'td');
        el.textContent = cell;
        tr.appendChild(el);
      });
      tbl.appendChild(tr);
    });
    if (matrix.length > 3) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = (matrix[0] || []).length;
      td.style.color = '#555';
      td.style.fontSize = '9px';
      td.textContent = `+ ${matrix.length - 3} more rows…`;
      tr.appendChild(td);
      tbl.appendChild(tr);
    }
    wrapDiv.appendChild(tbl);
    frag.appendChild(wrapDiv);

    // Locale row — built with DOM methods (no innerHTML) since values are dynamic
    const localeRow = document.createElement('div');
    localeRow.className = 'tf-locale-row';
    const inBadge = document.createElement('span');
    inBadge.className = 'tf-locale-badge';
    inBadge.textContent = `${localeFlag(inputLocale)} ${inputLocale}`;
    const arrow = document.createElement('span');
    arrow.textContent = '→';
    const outSpan = document.createElement('span');
    outSpan.textContent = `${localeFlag(currentPresetName())} ${currentPresetName()}`;
    localeRow.appendChild(inBadge);
    localeRow.appendChild(arrow);
    localeRow.appendChild(outSpan);
    frag.appendChild(localeRow);

    // Quick export buttons
    const quickRow = document.createElement('div');
    quickRow.className = 'tf-quick-export';
    [['csv', '⬇ CSV'], ['xlsx', '⬇ XLSX'], ['copy', '📋 Copy']].forEach(([key, label]) => {
      const btn = document.createElement('button');
      btn.className = `tf-btn ${key}`;
      btn.textContent = label;
      btn.addEventListener('click', () => doExport(key, btn));
      quickRow.appendChild(btn);
    });
    frag.appendChild(quickRow);

    return frag;
  }

  function renderFormatTab() {
    const frag = document.createDocumentFragment();

    // Input locale section
    const inputLabel = document.createElement('div');
    inputLabel.className = 'tf-label';
    inputLabel.textContent = 'Input (source page)';
    frag.appendChild(inputLabel);

    const inputBadge = document.createElement('div');
    inputBadge.className = 'tf-locale-badge';
    inputBadge.style.display = 'inline-block';
    inputBadge.style.marginBottom = '6px';
    inputBadge.textContent = `${localeFlag(inputLocale)} ${inputLocale} (auto-detected)`;
    frag.appendChild(inputBadge);

    // Input override row
    const overrideLabel = document.createElement('div');
    overrideLabel.className = 'tf-label';
    overrideLabel.style.marginTop = '4px';
    overrideLabel.textContent = 'Override:';
    frag.appendChild(overrideLabel);

    const overrideRow = document.createElement('div');
    overrideRow.className = 'tf-locale-override';
    ['german', 'english', 'swiss', 'french', 'international'].forEach(loc => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (inputLocale === loc ? ' active' : '');
      btn.textContent = `${localeFlag(loc)} ${loc}`;
      btn.addEventListener('click', () => { inputLocale = loc; render(); });
      overrideRow.appendChild(btn);
    });
    frag.appendChild(overrideRow);

    // Output presets
    const outLabel = document.createElement('div');
    outLabel.className = 'tf-label';
    outLabel.style.marginTop = '10px';
    outLabel.textContent = 'Output';
    frag.appendChild(outLabel);

    const presetsRow = document.createElement('div');
    presetsRow.className = 'tf-presets';
    Object.entries(PRESETS).forEach(([key, preset]) => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (currentPresetName() === key ? ' active' : '');
      btn.dataset.preset = key;
      btn.textContent = `${localeFlag(key)} ${key}`;
      btn.addEventListener('click', () => applyPreset(key));
      presetsRow.appendChild(btn);
    });
    frag.appendChild(presetsRow);

    // Individual controls
    const controls = document.createElement('div');
    controls.className = 'tf-controls';
    controls.appendChild(makeToggleControl('Thousands', 'thousandsSep', ['', '.', ',', "'", ' '], ['none', '.', ',', "'", 'sp']));
    controls.appendChild(makeToggleControl('Decimal',   'decimalSep',   ['.', ','],               ['.', ',']));
    frag.appendChild(controls);

    // Date format
    const dateLabel = document.createElement('div');
    dateLabel.className = 'tf-label';
    dateLabel.textContent = 'Date format';
    frag.appendChild(dateLabel);
    const dateRow = document.createElement('div');
    dateRow.style.display = 'flex';
    dateRow.style.gap = '4px';
    dateRow.style.flexWrap = 'wrap';
    dateRow.style.marginBottom = '8px';
    ['YYYY-MM-DD', 'DD.MM.YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY'].forEach(fmt => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (outputSettings.dateFormat === fmt ? ' active' : '');
      btn.style.fontFamily = 'monospace';
      btn.style.fontSize = '9px';
      btn.textContent = fmt;
      btn.addEventListener('click', () => { outputSettings.dateFormat = fmt; saveSettings(); render(); });
      dateRow.appendChild(btn);
    });
    frag.appendChild(dateRow);

    // Currency
    const currLabel = document.createElement('div');
    currLabel.className = 'tf-label';
    currLabel.textContent = 'Currency symbols';
    frag.appendChild(currLabel);
    const currRow = document.createElement('div');
    currRow.style.display = 'flex';
    currRow.style.gap = '4px';
    currRow.style.marginBottom = '8px';
    ['strip', 'keep'].forEach(val => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (outputSettings.currency === val ? ' active' : '');
      btn.textContent = val.charAt(0).toUpperCase() + val.slice(1);
      btn.addEventListener('click', () => { outputSettings.currency = val; saveSettings(); render(); });
      currRow.appendChild(btn);
    });
    frag.appendChild(currRow);

    // Transform preview — use textContent for the sample values (they come from page data; avoid innerHTML XSS)
    const sampleRaw = (matrix[1] && matrix[1].find(c => /[\d,.]/.test(c))) || '1.234,56';
    const sampleNorm = normalizeCell(sampleRaw, inputLocale, outputSettings);
    const preview = document.createElement('div');
    preview.className = 'tf-transform-preview';
    const fromSpan = document.createElement('span');
    fromSpan.className = 'from';
    fromSpan.textContent = sampleRaw;
    const toSpan = document.createElement('span');
    toSpan.className = 'to';
    toSpan.textContent = sampleNorm;
    preview.appendChild(fromSpan);
    preview.appendChild(document.createTextNode(' → '));
    preview.appendChild(toSpan);
    frag.appendChild(preview);

    return frag;
  }

  function renderExportTab() {
    const frag = document.createDocumentFragment();

    const outInfo = document.createElement('div');
    outInfo.style.cssText = 'color:#888;font-size:10px;margin-bottom:10px;';
    outInfo.textContent = `Output: ${localeFlag(currentPresetName())} ${currentPresetName()} · ${Math.max(0, matrix.length - 1)} rows · ${(matrix[0] || []).length} cols`;
    frag.appendChild(outInfo);

    [
      { key: 'csv',  icon: '⬇', label: 'Download CSV',          desc: 'comma-separated · UTF-8' },
      { key: 'xlsx', icon: '⬇', label: 'Download XLSX',         desc: 'numbers as numbers · dates as dates' },
      { key: 'copy', icon: '📋', label: 'Copy to Clipboard',     desc: 'tab-separated · pastes into Sheets / Excel' },
    ].forEach(({ key, icon, label, desc }) => {
      const btn = document.createElement('button');
      btn.className = `tf-export-btn ${key}`;
      const iconSpan = document.createElement('span');
      iconSpan.className = 'icon';
      iconSpan.textContent = icon;
      const textWrap = document.createElement('span');
      const labelDiv = document.createElement('div');
      labelDiv.className = 'label';
      labelDiv.textContent = label;
      const descDiv = document.createElement('div');
      descDiv.className = 'desc';
      descDiv.textContent = desc;
      textWrap.appendChild(labelDiv);
      textWrap.appendChild(descDiv);
      btn.appendChild(iconSpan);
      btn.appendChild(textWrap);
      btn.addEventListener('click', () => doExport(key, btn));
      frag.appendChild(btn);
    });

    const feedback = document.createElement('div');
    feedback.className = 'tf-feedback';
    frag.appendChild(feedback);

    return frag;
  }

  // Helpers used by renderPreviewTab / renderFormatTab

  function makeToggleControl(labelText, key, values, labels) {
    const group = document.createElement('div');
    group.className = 'tf-control-group';
    const lbl = document.createElement('div');
    lbl.className = 'tf-label';
    lbl.textContent = labelText;
    group.appendChild(lbl);
    const row = document.createElement('div');
    row.className = 'tf-toggle-row';
    values.forEach((val, i) => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (outputSettings[key] === val ? ' active' : '');
      btn.textContent = labels[i];
      btn.addEventListener('click', () => { outputSettings[key] = val; saveSettings(); render(); });
      row.appendChild(btn);
    });
    group.appendChild(row);
    return group;
  }

  function currentPresetName() {
    for (const [name, preset] of Object.entries(PRESETS)) {
      if (preset.thousandsSep === outputSettings.thousandsSep &&
          preset.decimalSep   === outputSettings.decimalSep   &&
          preset.dateFormat   === outputSettings.dateFormat) return name;
    }
    return 'custom';
  }

  function applyPreset(name) {
    outputSettings = { ...PRESETS[name], currency: outputSettings.currency };
    // Mark all preset buttons with correct active state before re-render
    // so stale references still reflect the updated active class.
    const presetBtns = shadow.querySelectorAll('.tf-presets .tf-btn');
    presetBtns.forEach(btn => {
      if (btn.dataset.preset === name) btn.classList.add('active');
      else btn.classList.remove('active');
    });
    saveSettings();
    render();
  }

  function saveSettings() {
    chrome.storage.sync.set({ tfOutputSettings: outputSettings });
  }

  function localeFlag(locale) {
    const flags = { german: '🇩🇪', english: '🇬🇧', swiss: '🇨🇭', french: '🇫🇷', international: '🌐', unknown: '❓', custom: '⚙️' };
    return flags[locale] || '🌐';
  }

  function doExport(type, triggerEl) {
    const normalized = matrix.map(row => row.map(cell => normalizeCell(cell, inputLocale, outputSettings)));
    const feedback = panelEl.querySelector('.tf-feedback');

    function showFeedback(msg, isError) {
      if (!feedback) return;
      feedback.textContent = msg;
      feedback.className = 'tf-feedback ' + (isError ? 'error' : 'success');
      setTimeout(() => { if (feedback) feedback.className = 'tf-feedback'; }, 3000);
    }

    if (type === 'csv') {
      const csv = '﻿' + matrixToCSV(normalized);
      downloadFile('table.csv', csv, 'text/csv;charset=utf-8');
      showFeedback('✓ CSV downloaded!', false);
    } else if (type === 'xlsx') {
      try {
        const buf = matrixToXLSX(normalized);
        downloadFile('table.xlsx', buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        showFeedback('✓ XLSX downloaded!', false);
      } catch (e) {
        const csv = '﻿' + matrixToCSV(normalized);
        downloadFile('table.csv', csv, 'text/csv;charset=utf-8');
        showFeedback('XLSX failed — downloaded as CSV instead.', true);
      }
    } else if (type === 'copy') {
      const tsv = matrixToTSV(normalized);
      copyToClipboard(tsv)
        .then(() => showFeedback('✓ Copied to clipboard!', false))
        .catch(() => showFeedback('Clipboard blocked — allow access in browser settings.', true));
    }
  }

  function switchTab(tab) {
    currentTab = tab;
    render();
  }

  function destroy() {
    destroyed = true;
    host.remove();
  }

  render();

  return { destroy, switchTab };
}

const PANEL_WIDTH = 260; // keep in sync with .tf-panel width in panel.css

function positionPanel(host, anchorEl) {
  const rect = anchorEl.getBoundingClientRect();
  const margin = 8;
  const viewportW = window.innerWidth || document.documentElement.clientWidth || 0;
  const viewportH = window.innerHeight || document.documentElement.clientHeight || 0;

  // Prefer placing the panel to the right of the table; if that would overflow
  // the viewport, flip to the left side, then clamp into view as a last resort.
  let left = rect.right + margin;
  if (left + PANEL_WIDTH + margin > viewportW) {
    left = rect.left - PANEL_WIDTH - margin; // flip to the left of the table
  }
  left = Math.max(margin, Math.min(left, viewportW - PANEL_WIDTH - margin));

  // Clamp top so the panel's full (possibly capped) height stays on-screen.
  const panelH = host.getBoundingClientRect().height || 0;
  let top = Math.max(margin, rect.top);
  if (viewportH) top = Math.min(top, Math.max(margin, viewportH - panelH - margin));

  host.style.position = 'fixed';
  host.style.top = `${top}px`;
  host.style.left = `${left}px`;
  host.style.zIndex = '2147483647';
}

module.exports = { createPanel };
