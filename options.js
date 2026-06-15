'use strict';

// Both features default to on.
const DEFAULTS = { tfShowBadge: true, tfShowHighlight: true };
const KEYS = Object.keys(DEFAULTS);

const savedEl = document.getElementById('saved');
let savedTimer = null;

function flashSaved() {
  savedEl.classList.add('show');
  if (savedTimer) clearTimeout(savedTimer);
  savedTimer = setTimeout(() => savedEl.classList.remove('show'), 1200);
}

// Load current values into the checkboxes.
chrome.storage.sync.get(DEFAULTS, (settings) => {
  for (const key of KEYS) {
    const box = document.getElementById(key);
    if (box) box.checked = settings[key] !== false;
  }
});

// Persist on change.
for (const key of KEYS) {
  const box = document.getElementById(key);
  if (!box) continue;
  box.addEventListener('change', () => {
    chrome.storage.sync.set({ [key]: box.checked }, flashSaved);
  });
}
