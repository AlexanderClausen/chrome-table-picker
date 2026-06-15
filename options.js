'use strict';

// All settings with their defaults and how each maps to a control.
const DEFAULTS = {
  tfShowBadge: true,
  tfShowHighlight: true,
  tfPreviewRows: 5,
  tfPreviewFormat: 'input',
  tfPanelWidth: 260,
};

// Per-key validation for numeric fields.
const RANGES = {
  tfPreviewRows: { min: 1, max: 100 },
  tfPanelWidth: { min: 200, max: 640 },
};

const savedEl = document.getElementById('saved');
let savedTimer = null;

function flashSaved() {
  savedEl.classList.add('show');
  if (savedTimer) clearTimeout(savedTimer);
  savedTimer = setTimeout(() => savedEl.classList.remove('show'), 1200);
}

function clampInt(value, key) {
  const r = RANGES[key];
  let n = Math.round(Number(value));
  if (!Number.isFinite(n)) n = DEFAULTS[key];
  return Math.max(r.min, Math.min(r.max, n));
}

// Load current values into the controls.
chrome.storage.sync.get(DEFAULTS, (settings) => {
  for (const key of Object.keys(DEFAULTS)) {
    const el = document.getElementById(key);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = settings[key] !== false;
    else el.value = settings[key];
  }
});

// Persist on change.
for (const key of Object.keys(DEFAULTS)) {
  const el = document.getElementById(key);
  if (!el) continue;
  el.addEventListener('change', () => {
    let value;
    if (el.type === 'checkbox') value = el.checked;
    else if (el.type === 'number') { value = clampInt(el.value, key); el.value = value; }
    else value = el.value;
    chrome.storage.sync.set({ [key]: value }, flashSaved);
  });
}
