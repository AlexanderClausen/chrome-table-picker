'use strict';

const panelCSS = require('./panel.css');
const { DEFAULT_OUTPUT, PRESETS, normalizeCell, toTypedValue, localeToInputSettings } = require('./format');
const { matrixToCSV, matrixToTSV, matrixToXLSX, downloadFile, copyToClipboard } = require('./export');

// Brand-coloured inline SVG icons (static, trusted constants — safe for innerHTML).
const ICONS = {
  // Blue document with text lines — CSV / plain text
  csv: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2" fill="#2563eb"/><path d="M8 8h8M8 11.5h8M8 15h5" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></svg>',
  // Excel: dark-green tile with a white X
  xlsx: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="18" height="18" rx="2.5" fill="#1f7244"/><path d="M8.5 8l7 8M15.5 8l-7 8" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  // Google Sheets: green tile with a white grid
  gsheet: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2.5" fill="#0f9d58"/><path d="M7.5 9.5h9M7.5 12.5h9M7.5 15.5h9M12 9.5v6" stroke="#fff" stroke-width="1.4"/></svg>',
  // Amber clipboard — copy
  copy: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="6" y="4.5" width="12" height="15.5" rx="2" fill="#d97706"/><rect x="9" y="2.5" width="6" height="4" rx="1.2" fill="#b45309"/></svg>',
};

function createPanel(anchorEl, matrix, detectedLocale) {
  // --- State ---
  let outputSettings = { ...DEFAULT_OUTPUT };
  let inputLocale = detectedLocale;                          // detected name, for the badge
  let inputSettings = localeToInputSettings(detectedLocale); // separators used for parsing
  let inputEdited = false;                                   // user tweaked input controls this session
  let editInput = false;                                     // input controls expanded
  let outputCustom = false;                                  // output individual controls expanded
  let currentTab = 'preview';
  let destroyed = false;
  // Display preferences (configurable on the options page; defaults match prior behaviour)
  let previewRows = 5;            // number of DATA rows shown per "page" of the preview
  let previewShown = 5;           // data rows currently revealed (grows via "show more")
  let previewFormat = 'input';    // 'input' (raw page values) | 'output' (formatted)
  let panelWidth = 260;           // popup width in px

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
    panelEl.style.width = `${panelWidth}px`;
    panelEl.innerHTML = '';
    panelEl.appendChild(renderHeader());
    panelEl.appendChild(renderTabs());
    const body = document.createElement('div');
    body.className = 'tf-body';
    if (currentTab === 'preview') body.appendChild(renderPreviewTab());
    else if (currentTab === 'format') body.appendChild(renderFormatTab());
    else body.appendChild(renderExportTab());
    panelEl.appendChild(body);
    // Re-clamp position now that the panel's real size is known
    positionPanel();
  }

  // Load display + output preferences from storage, then re-render.
  function loadSettings() {
    chrome.storage.sync.get(
      { tfOutputSettings: null, tfPreviewRows: previewRows, tfPreviewFormat: previewFormat, tfPanelWidth: panelWidth },
      (result) => {
        if (destroyed) return; // panel was closed before storage resolved
        if (result && result.tfOutputSettings) {
          outputSettings = { ...DEFAULT_OUTPUT, ...result.tfOutputSettings };
          outputCustom = currentPresetName() === 'custom'; // persisted custom config → show controls
        }
        if (result && result.tfPreviewRows != null) previewRows = clampInt(result.tfPreviewRows, 1, 100);
        previewShown = previewRows; // start collapsed to one page
        if (result && result.tfPreviewFormat) previewFormat = result.tfPreviewFormat;
        if (result && result.tfPanelWidth != null) panelWidth = clampInt(result.tfPanelWidth, 200, 640);
        render();
      }
    );
  }

  // Clamp an arbitrary stored value to a sane integer range.
  function clampInt(v, min, max) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  // Position the popup next to the table, flipping/clamping to stay on screen.
  function positionPanel() {
    const rect = anchorEl.getBoundingClientRect();
    const margin = 8;
    const viewportW = window.innerWidth || document.documentElement.clientWidth || 0;
    const viewportH = window.innerHeight || document.documentElement.clientHeight || 0;
    const w = host.getBoundingClientRect().width || panelWidth;

    let left = rect.right + margin;
    if (left + w + margin > viewportW) left = rect.left - w - margin; // flip to the left
    left = Math.max(margin, Math.min(left, Math.max(margin, viewportW - w - margin)));

    const h = host.getBoundingClientRect().height || 0;
    let top = Math.max(margin, rect.top);
    if (viewportH) top = Math.min(top, Math.max(margin, viewportH - h - margin));

    host.style.position = 'fixed';
    host.style.top = `${top}px`;
    host.style.left = `${left}px`;
    host.style.zIndex = '2147483647';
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

    // Mini preview table: header row + `previewShown` data rows, shown in the
    // selected format (raw input, or normalized output).
    const wrapDiv = document.createElement('div');
    wrapDiv.className = 'tf-preview-wrap';
    const tbl = document.createElement('table');
    const shownCount = previewShown + 1; // +1 for the header row
    const preview = matrix.slice(0, shownCount);
    preview.forEach((rowData, i) => {
      const tr = document.createElement('tr');
      rowData.forEach(cell => {
        const el = document.createElement(i === 0 ? 'th' : 'td');
        // Header stays raw; data cells reflect the chosen preview format.
        el.textContent = (i === 0 || previewFormat === 'input')
          ? cell
          : normalizeCell(cell, inputSettings, outputSettings);
        tr.appendChild(el);
      });
      tbl.appendChild(tr);
    });
    if (matrix.length > shownCount) {
      const remaining = matrix.length - shownCount;
      const step = Math.min(previewRows, remaining);
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.className = 'tf-more';
      td.colSpan = (matrix[0] || []).length;
      td.textContent = `+ ${remaining} more rows — click to show ${step} more`;
      td.addEventListener('click', () => { previewShown += previewRows; render(); });
      tr.appendChild(td);
      tbl.appendChild(tr);
    }
    wrapDiv.appendChild(tbl);
    frag.appendChild(wrapDiv);

    // Tell the user which format the preview is showing.
    const fmtNote = document.createElement('div');
    fmtNote.className = 'tf-label';
    fmtNote.style.marginBottom = '6px';
    fmtNote.textContent = previewFormat === 'output' ? 'Preview: output format' : 'Preview: input (raw)';
    frag.appendChild(fmtNote);

    // Locale row — built with DOM methods (no innerHTML) since values are dynamic
    const localeRow = document.createElement('div');
    localeRow.className = 'tf-locale-row';
    const inBadge = document.createElement('span');
    inBadge.className = 'tf-locale-badge';
    inBadge.textContent = inputEdited ? '⚙️ custom' : `${localeFlag(inputLocale)} ${inputLocale}`;
    const arrow = document.createElement('span');
    arrow.textContent = '→';
    const outSpan = document.createElement('span');
    outSpan.className = 'tf-locale-badge'; // match the input badge so both sides look consistent
    outSpan.textContent = `${localeFlag(outputName())} ${outputName()}`;
    localeRow.appendChild(inBadge);
    localeRow.appendChild(arrow);
    localeRow.appendChild(outSpan);
    frag.appendChild(localeRow);

    // Quick export buttons
    const quickRow = document.createElement('div');
    quickRow.className = 'tf-quick-export';
    [['csv', 'CSV'], ['xlsx', 'XLSX'], ['gsheet', 'Sheets'], ['copy', 'Copy']].forEach(([key, label]) => {
      const btn = document.createElement('button');
      btn.className = `tf-btn ${key}`;
      const icon = document.createElement('span');
      icon.className = 'qicon';
      icon.innerHTML = ICONS[key]; // static, trusted SVG constant
      const text = document.createElement('span');
      text.textContent = label;
      btn.appendChild(icon);
      btn.appendChild(text);
      btn.addEventListener('click', () => doExport(key, btn));
      quickRow.appendChild(btn);
    });
    frag.appendChild(quickRow);

    return frag;
  }

  function renderFormatTab() {
    const frag = document.createDocumentFragment();

    // --- Input section: detected locale + an Edit toggle for individual controls ---
    const inputLabel = document.createElement('div');
    inputLabel.className = 'tf-label';
    inputLabel.textContent = 'Input (source page)';
    frag.appendChild(inputLabel);

    const inputRow = document.createElement('div');
    inputRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin-bottom:6px;';
    const inputBadge = document.createElement('span');
    inputBadge.className = 'tf-locale-badge';
    inputBadge.textContent = inputEdited
      ? '⚙️ custom (edited)'
      : `${localeFlag(inputLocale)} ${inputLocale} (auto-detected)`;
    const editBtn = document.createElement('button');
    editBtn.className = 'tf-btn' + (editInput ? ' active' : '');
    editBtn.dataset.editInput = '';
    editBtn.textContent = editInput ? 'Done' : 'Edit';
    editBtn.addEventListener('click', () => { editInput = !editInput; render(); });
    inputRow.appendChild(inputBadge);
    inputRow.appendChild(editBtn);
    frag.appendChild(inputRow);

    if (editInput) {
      // Same presets as Output; the auto-detected locale is marked with a dot.
      const inPresets = document.createElement('div');
      inPresets.className = 'tf-presets';
      Object.keys(PRESETS).forEach(key => {
        const btn = document.createElement('button');
        btn.className = 'tf-btn' + (inputPresetName() === key ? ' active' : '');
        btn.dataset.inputPreset = key;
        const isAuto = key === detectedLocale;
        btn.textContent = `${localeFlag(key)} ${key}${isAuto ? ' •' : ''}`;
        if (isAuto) btn.title = 'Auto-detected format';
        btn.addEventListener('click', () => applyInputPreset(key));
        inPresets.appendChild(btn);
      });
      frag.appendChild(inPresets);

      // Individual controls underneath
      const inControls = document.createElement('div');
      inControls.className = 'tf-controls';
      inControls.appendChild(makeToggleControl('Thousands', inputSettings.thousandsSep,
        ['', '.', ',', "'", ' '], ['none', '.', ',', "'", 'sp'],
        v => { inputSettings.thousandsSep = v; inputEdited = true; render(); }));
      inControls.appendChild(makeToggleControl('Decimal', inputSettings.decimalSep,
        ['.', ','], ['.', ','],
        v => { inputSettings.decimalSep = v; inputEdited = true; render(); }));
      frag.appendChild(inControls);
      frag.appendChild(makeDateFormatRow(inputSettings.dateFormat,
        v => { inputSettings.dateFormat = v; inputEdited = true; render(); }));

      // Return to auto-detected
      const resetBtn = document.createElement('button');
      resetBtn.className = 'tf-btn';
      resetBtn.dataset.inputReset = '';
      resetBtn.style.marginBottom = '4px';
      resetBtn.textContent = '↺ Return to auto-detected';
      resetBtn.addEventListener('click', resetInputAuto);
      frag.appendChild(resetBtn);
    }

    // --- Output section: presets, with individual controls only in Custom mode ---
    const outLabel = document.createElement('div');
    outLabel.className = 'tf-label';
    outLabel.style.marginTop = '10px';
    outLabel.textContent = 'Output';
    frag.appendChild(outLabel);

    const presetsRow = document.createElement('div');
    presetsRow.className = 'tf-presets';
    Object.keys(PRESETS).forEach(key => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (!outputCustom && currentPresetName() === key ? ' active' : '');
      btn.dataset.preset = key;
      btn.textContent = `${localeFlag(key)} ${key}`;
      btn.addEventListener('click', () => applyPreset(key));
      presetsRow.appendChild(btn);
    });
    // Custom toggle — reveals the individual controls
    const customBtn = document.createElement('button');
    customBtn.className = 'tf-btn' + (outputCustom ? ' active' : '');
    customBtn.dataset.preset = 'custom';
    customBtn.textContent = '⚙️ custom';
    customBtn.addEventListener('click', () => { outputCustom = true; render(); });
    presetsRow.appendChild(customBtn);
    frag.appendChild(presetsRow);

    if (outputCustom) {
      const controls = document.createElement('div');
      controls.className = 'tf-controls';
      controls.appendChild(makeToggleControl('Thousands', outputSettings.thousandsSep,
        ['', '.', ',', "'", ' '], ['none', '.', ',', "'", 'sp'],
        v => { outputSettings.thousandsSep = v; saveSettings(); render(); }));
      controls.appendChild(makeToggleControl('Decimal', outputSettings.decimalSep,
        ['.', ','], ['.', ','],
        v => { outputSettings.decimalSep = v; saveSettings(); render(); }));
      frag.appendChild(controls);

      frag.appendChild(makeDateFormatRow(outputSettings.dateFormat,
        v => { outputSettings.dateFormat = v; saveSettings(); render(); }));

      // Currency
      const currLabel = document.createElement('div');
      currLabel.className = 'tf-label';
      currLabel.textContent = 'Currency symbols';
      frag.appendChild(currLabel);
      const currRow = document.createElement('div');
      currRow.style.cssText = 'display:flex;gap:4px;margin-bottom:8px;';
      ['strip', 'keep'].forEach(val => {
        const btn = document.createElement('button');
        btn.className = 'tf-btn' + (outputSettings.currency === val ? ' active' : '');
        btn.textContent = val.charAt(0).toUpperCase() + val.slice(1);
        btn.addEventListener('click', () => { outputSettings.currency = val; saveSettings(); render(); });
        currRow.appendChild(btn);
      });
      frag.appendChild(currRow);
    }

    // Transform preview — use textContent for the sample values (they come from page data; avoid innerHTML XSS)
    const sampleRaw = (matrix[1] && matrix[1].find(c => /[\d,.]/.test(c))) || '1.234,56';
    const sampleNorm = normalizeCell(sampleRaw, inputSettings, outputSettings);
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

  // A row of date-format choices bound to `current`, calling onPick(value) on click.
  function makeDateFormatRow(current, onPick) {
    const wrap = document.createElement('div');
    const dateLabel = document.createElement('div');
    dateLabel.className = 'tf-label';
    dateLabel.textContent = 'Date format';
    wrap.appendChild(dateLabel);
    const dateRow = document.createElement('div');
    dateRow.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;';
    ['YYYY-MM-DD', 'DD.MM.YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY'].forEach(fmt => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (current === fmt ? ' active' : '');
      btn.style.fontFamily = 'monospace';
      btn.style.fontSize = '9px';
      btn.textContent = fmt;
      btn.addEventListener('click', () => onPick(fmt));
      dateRow.appendChild(btn);
    });
    wrap.appendChild(dateRow);
    return wrap;
  }

  function renderExportTab() {
    const frag = document.createDocumentFragment();

    const outInfo = document.createElement('div');
    outInfo.style.cssText = 'color:#888;font-size:10px;margin-bottom:10px;';
    outInfo.textContent = `Output: ${localeFlag(outputName())} ${outputName()} · ${Math.max(0, matrix.length - 1)} rows · ${(matrix[0] || []).length} cols`;
    frag.appendChild(outInfo);

    [
      { key: 'csv',    label: 'Download CSV',          desc: 'comma-separated · UTF-8' },
      { key: 'xlsx',   label: 'Download XLSX',         desc: 'numbers as numbers · dates as dates' },
      { key: 'gsheet', label: 'Open in Google Sheets', desc: 'opens a new sheet — paste with ⌘/Ctrl+V' },
      { key: 'copy',   label: 'Copy to Clipboard',     desc: 'tab-separated · pastes into Sheets / Excel' },
    ].forEach(({ key, label, desc }) => {
      const btn = document.createElement('button');
      btn.className = `tf-export-btn ${key}`;
      const iconSpan = document.createElement('span');
      iconSpan.className = 'icon';
      iconSpan.innerHTML = ICONS[key]; // static, trusted SVG constant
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

  // Generic toggle: highlights the button matching `current`, calls onPick(value) on click.
  function makeToggleControl(labelText, current, values, labels, onPick) {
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
      btn.className = 'tf-btn' + (current === val ? ' active' : '');
      btn.textContent = labels[i];
      btn.addEventListener('click', () => onPick(val));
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
    outputCustom = false; // a named preset is selected — hide the individual controls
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

  // Display name for the current output config (used in Preview / Export tabs).
  function outputName() {
    return outputCustom ? 'custom' : currentPresetName();
  }

  // Which preset (if any) the current INPUT settings match.
  function inputPresetName() {
    for (const [name, preset] of Object.entries(PRESETS)) {
      if (preset.thousandsSep === inputSettings.thousandsSep &&
          preset.decimalSep   === inputSettings.decimalSep   &&
          preset.dateFormat   === inputSettings.dateFormat) return name;
    }
    return 'custom';
  }

  function applyInputPreset(name) {
    inputSettings = localeToInputSettings(name);
    // Picking the auto-detected locale's preset is effectively "back to auto".
    inputEdited = name !== detectedLocale;
    render();
  }

  function resetInputAuto() {
    inputSettings = localeToInputSettings(detectedLocale);
    inputEdited = false;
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
    // Text formats apply the chosen output formatting…
    const normalized = () => matrix.map(row => row.map(cell => normalizeCell(cell, inputSettings, outputSettings)));
    const feedback = panelEl.querySelector('.tf-feedback');

    function showFeedback(msg, isError) {
      if (!feedback) return;
      feedback.textContent = msg;
      feedback.className = 'tf-feedback ' + (isError ? 'error' : 'success');
      setTimeout(() => { if (feedback) feedback.className = 'tf-feedback'; }, 3000);
    }

    if (type === 'csv') {
      const csv = '﻿' + matrixToCSV(normalized());
      downloadFile('table.csv', csv, 'text/csv;charset=utf-8');
      showFeedback('✓ CSV downloaded!', false);
    } else if (type === 'xlsx') {
      try {
        // …but XLSX writes native typed values (numbers/dates) and ignores output
        // formatting, so Excel renders them in the viewer's own locale.
        const typed = matrix.map(row => row.map(cell => toTypedValue(cell, inputSettings)));
        const buf = matrixToXLSX(typed);
        downloadFile('table.xlsx', buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        showFeedback('✓ XLSX downloaded!', false);
      } catch (e) {
        const csv = '﻿' + matrixToCSV(normalized());
        downloadFile('table.csv', csv, 'text/csv;charset=utf-8');
        showFeedback('XLSX failed — downloaded as CSV instead.', true);
      }
    } else if (type === 'copy') {
      const tsv = matrixToTSV(normalized());
      copyToClipboard(tsv)
        .then(() => showFeedback('✓ Copied to clipboard!', false))
        .catch(() => showFeedback('Clipboard blocked — allow access in browser settings.', true));
    } else if (type === 'gsheet') {
      // Zero-setup: copy the table (TSV) and open a fresh blank Google Sheet so
      // the user can paste it in with Cmd/Ctrl+V. Start the copy first (while the
      // page still has focus), then open the tab within the same click gesture so
      // the popup isn't blocked.
      const tsv = matrixToTSV(normalized());
      const copyPromise = copyToClipboard(tsv);
      // Drop a short-lived flag so our content script in the new Sheets tab can
      // show a "press ⌘/Ctrl+V to paste" reminder (the panel's own feedback is on
      // the original tab and won't be visible once Sheets takes focus).
      try { chrome.storage.local.set({ tfPendingPaste: Date.now() }); } catch (e) { /* storage.local may be unavailable */ }
      window.open('https://sheets.new', '_blank', 'noopener');
      copyPromise
        .then(() => showFeedback('Copied! Paste into the new Sheets tab (⌘/Ctrl+V).', false))
        .catch(() => showFeedback('Sheet opened, but copy failed — use Copy, then paste.', true));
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

  render();        // initial paint with defaults (host/panelEl now exist)
  loadSettings();  // then apply stored preferences and re-render

  return { destroy, switchTab };
}

module.exports = { createPanel };
