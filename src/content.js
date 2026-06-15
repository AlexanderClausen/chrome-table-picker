'use strict';

const { createPanel } = require('./panel');
const { detectLocale, DEFAULT_OUTPUT } = require('./format');
const { tableToMatrix } = require('./export');

const BADGE_ATTR = 'data-tf-injected';

const BADGE_STYLE = `
  .tf-wrap { position: relative; display: block; width: 100%; }
  .tf-badge {
    /* Sit just INSIDE the top-right corner so an overflow-clipping ancestor
       can't cut the badge off (a negative top got clipped on some grids). */
    position: absolute; top: 3px; right: 3px;
    background: #3b82f6; color: #fff;
    font-size: 11px; font-family: sans-serif;
    padding: 3px 9px; border-radius: 10px;
    cursor: pointer; z-index: 2147483646;
    border: none; box-shadow: 0 2px 8px rgba(0,0,0,0.45);
    transition: background 0.15s;
  }
  .tf-badge:hover { background: #2563eb; }
  /* outline-offset is NEGATIVE so the frame is drawn just inside the table edge,
     where it survives clipping by a scroll/overflow container (a positive,
     outside offset was being clipped away entirely). */
  .tf-highlight { outline: 2px solid #4ade80 !important; outline-offset: -2px !important; }
  /* Settings toggles — classes are set on <html> from stored preferences */
  html.tf-no-badge .tf-badge { display: none !important; }
  html.tf-no-highlight .tf-highlight { outline: none !important; }
`;

// Setting keys + defaults (both features on by default)
const SETTINGS_DEFAULTS = { tfShowBadge: true, tfShowHighlight: true };

function findTables(root) {
  return Array.from(root.querySelectorAll('table')).filter(t => !t.hasAttribute('data-tf-skip'));
}

// Walk up from an element to the nearest enclosing <table>, or null.
function findEnclosingTable(el) {
  let node = el;
  while (node && node.nodeType === 1) {
    if (node.tagName === 'TABLE') return node;
    node = node.parentElement;
  }
  return null;
}

// Reflect badge/highlight preferences as classes on <html> (CSS does the hiding,
// so toggling is instant and fully reversible without touching injected nodes).
function applyVisibilitySettings(settings) {
  const root = document.documentElement;
  if (!root) return;
  root.classList.toggle('tf-no-badge', settings.tfShowBadge === false);
  root.classList.toggle('tf-no-highlight', settings.tfShowHighlight === false);
}

function isGoogleSheetsUrl(href) {
  return /^https:\/\/docs\.google\.com\/spreadsheets\//.test(href || '');
}

// Floating reminder shown in the newly-opened Google Sheets tab telling the user
// to paste. Self-contained inline styles so it doesn't depend on injected CSS.
function showPasteBanner() {
  if (document.getElementById('tf-paste-banner')) return;
  const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || '');
  const bar = document.createElement('div');
  bar.id = 'tf-paste-banner';
  bar.setAttribute('style', [
    'position:fixed', 'top:96px', 'left:50%', 'transform:translateX(-50%)',
    'z-index:2147483647', 'background:#16a34a', 'color:#fff',
    'font:700 17px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
    'padding:16px 24px', 'border-radius:12px', 'box-shadow:0 10px 34px rgba(0,0,0,0.35)',
    'display:flex', 'align-items:center', 'gap:18px', 'max-width:90vw',
  ].join(';'));
  const msg = document.createElement('span');
  msg.style.display = 'flex';
  msg.style.alignItems = 'center';
  msg.style.gap = '10px';
  const emoji = document.createElement('span');
  emoji.style.fontSize = '22px';
  emoji.textContent = '📋';
  const text = document.createElement('span');
  const kbd = isMac ? '⌘V' : 'Ctrl+V';
  text.textContent = `Press ${kbd} to paste your table`;
  msg.appendChild(emoji);
  msg.appendChild(text);
  const close = document.createElement('button');
  close.textContent = '✕';
  close.setAttribute('style', 'background:rgba(255,255,255,0.2);border:none;color:#fff;font-size:16px;cursor:pointer;padding:4px 9px;border-radius:6px;line-height:1;');
  close.addEventListener('click', () => bar.remove());
  bar.appendChild(msg);
  bar.appendChild(close);
  document.body.appendChild(bar);
  setTimeout(() => { const b = document.getElementById('tf-paste-banner'); if (b) b.remove(); }, 15000);
}

// If we just opened this Sheets tab from a "Open in Google Sheets" export,
// surface a paste reminder, then clear the one-shot flag.
function maybeShowPasteReminder() {
  if (!isGoogleSheetsUrl(location.href)) return;
  chrome.storage.local.get('tfPendingPaste', (res) => {
    const ts = res && res.tfPendingPaste;
    if (ts && Date.now() - ts < 60000) {
      chrome.storage.local.remove('tfPendingPaste');
      showPasteBanner();
    }
  });
}

function injectBadge(table, onClick) {
  if (table.hasAttribute(BADGE_ATTR)) return;
  table.setAttribute(BADGE_ATTR, '');

  // Wrap table in relative container
  const wrap = document.createElement('div');
  wrap.className = 'tf-wrap';
  table.parentNode.insertBefore(wrap, table);
  wrap.appendChild(table);

  // Inject badge
  const badge = document.createElement('button');
  badge.className = 'tf-badge';
  badge.textContent = '↓ Export';
  badge.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick(table);
  });
  wrap.appendChild(badge);

  // Hover highlight
  table.addEventListener('mouseenter', () => table.classList.add('tf-highlight'));
  table.addEventListener('mouseleave', () => table.classList.remove('tf-highlight'));
}

let activePanel = null;
let pendingOutsideTimer = null;   // setTimeout id for the not-yet-registered outside-click listener
let removeOutsideListener = null; // tears down the currently-registered outside-click listener

// Close the active panel and clean up its outside-click listener / pending timer.
// Safe to call when nothing is open.
function closeActivePanel() {
  if (pendingOutsideTimer !== null) { clearTimeout(pendingOutsideTimer); pendingOutsideTimer = null; }
  if (removeOutsideListener) { removeOutsideListener(); removeOutsideListener = null; }
  if (activePanel) { activePanel.destroy(); activePanel = null; }
}

function handleTableClick(table) {
  // Replacing any existing panel — tear it (and its listener) down first so
  // listeners from prior panels never leak.
  closeActivePanel();

  const matrix = tableToMatrix(table);
  const allCells = matrix.flat();
  const { locale } = detectLocale(allCells);

  activePanel = createPanel(table, matrix, locale);

  // Dismiss on outside click
  function onOutsideClick(e) {
    const host = document.getElementById('tf-host');
    if (host && !host.contains(e.target)) {
      closeActivePanel();
    }
  }
  // Slight delay so the badge click that opened the panel doesn't immediately close it
  pendingOutsideTimer = setTimeout(() => {
    pendingOutsideTimer = null;
    document.addEventListener('click', onOutsideClick, true);
    removeOutsideListener = () => document.removeEventListener('click', onOutsideClick, true);
  }, 50);
}

// The table under the most recent right-click, for the context-menu action.
let lastContextTable = null;

function init() {
  // Inject global badge styles
  if (!document.getElementById('tf-global-styles')) {
    const style = document.createElement('style');
    style.id = 'tf-global-styles';
    style.textContent = BADGE_STYLE;
    document.head.appendChild(style);
  }

  // If this tab was opened by an "Open in Google Sheets" export, remind the user to paste.
  maybeShowPasteReminder();

  // Apply saved badge/highlight preferences, and keep them live.
  chrome.storage.sync.get(SETTINGS_DEFAULTS, (settings) => {
    applyVisibilitySettings(settings);
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    if ('tfShowBadge' in changes || 'tfShowHighlight' in changes) {
      chrome.storage.sync.get(SETTINGS_DEFAULTS, (settings) => applyVisibilitySettings(settings));
    }
  });

  // Inject badges on all existing tables
  findTables(document).forEach(t => injectBadge(t, handleTableClick));

  // Watch for new tables
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.tagName === 'TABLE' && !node.hasAttribute('data-tf-skip')) {
          injectBadge(node, handleTableClick);
        }
        if (node.querySelectorAll) {
          findTables(node).forEach(t => injectBadge(t, handleTableClick));
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Track the table under the cursor on right-click so the context-menu action
  // (handled in the background service worker) knows which table to open.
  document.addEventListener('contextmenu', (e) => {
    lastContextTable = findEnclosingTable(e.target);
  }, true);

  // The background service worker tells us when the user picks "Export this table".
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'tf-open-panel' && lastContextTable) {
      handleTableClick(lastContextTable);
    }
  });
}

// Auto-run as a content script, but never during Jest tests
if (typeof process === 'undefined' || !process.env.JEST_WORKER_ID) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}

module.exports = {
  findTables, injectBadge, handleTableClick, BADGE_ATTR,
  findEnclosingTable, applyVisibilitySettings, SETTINGS_DEFAULTS,
  isGoogleSheetsUrl, showPasteBanner,
};
