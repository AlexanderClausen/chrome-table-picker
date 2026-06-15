'use strict';

const { createPanel } = require('./panel');
const { detectLocale, DEFAULT_OUTPUT } = require('./format');
const { tableToMatrix } = require('./export');

const BADGE_STYLE = `
  /* A single shared, page-level overlay button positioned over the hovered
     table. It is NOT injected into the table's DOM (no wrapping/re-parenting),
     so the host page's own clicks and layout are never disturbed. */
  .tf-export-overlay {
    position: fixed; display: none;
    background: #3b82f6; color: #fff;
    font: 600 11px -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
    padding: 3px 9px; border-radius: 10px;
    cursor: pointer; z-index: 2147483646;
    border: none; box-shadow: 0 2px 8px rgba(0,0,0,0.45);
    transition: background 0.15s;
  }
  .tf-export-overlay:hover { background: #2563eb; }
  /* outline-offset is NEGATIVE so the frame is drawn just inside the table edge,
     where it survives clipping by a scroll/overflow container. */
  .tf-highlight { outline: 2px solid #4ade80 !important; outline-offset: -2px !important; }
  /* Settings toggles — classes are set on <html> from stored preferences */
  html.tf-no-badge .tf-export-overlay { display: none !important; }
  html.tf-no-highlight .tf-highlight { outline: none !important; }
`;

// Setting keys + defaults (both features on by default)
const SETTINGS_DEFAULTS = { tfShowBadge: true, tfShowHighlight: true };

// Tables we should NOT offer to export: explicitly opted out, or layout tables
// (role=presentation/none) which are used purely for page structure.
function isExcludedTable(table) {
  if (!table || table.tagName !== 'TABLE') return true;
  if (table.hasAttribute('data-tf-skip')) return true;
  const role = (table.getAttribute('role') || '').toLowerCase();
  if (role === 'presentation' || role === 'none') return true;
  return false;
}

function findTables(root) {
  return Array.from(root.querySelectorAll('table')).filter(t => !isExcludedTable(t));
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

// --- Shared overlay badge (one element, reused for whichever table is hovered) ---
let overlayBadge = null;
let currentHoverTable = null;

function getOverlayBadge() {
  if (overlayBadge && document.documentElement.contains(overlayBadge)) return overlayBadge;
  const badge = document.createElement('button');
  badge.className = 'tf-export-overlay';
  badge.textContent = '↓ Export';
  badge.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (currentHoverTable) handleTableClick(currentHoverTable);
  });
  (document.body || document.documentElement).appendChild(badge);
  overlayBadge = badge;
  return badge;
}

function setHighlight(table) {
  if (currentHoverTable && currentHoverTable !== table) currentHoverTable.classList.remove('tf-highlight');
  if (table) table.classList.add('tf-highlight');
}

// Show the overlay anchored to the table's top-right corner (viewport coords,
// since the badge is position:fixed). No change to the table's own DOM.
function showBadgeForTable(table) {
  const badge = getOverlayBadge();
  setHighlight(table);
  currentHoverTable = table;
  badge.style.display = 'block';
  const rect = table.getBoundingClientRect();
  const bw = badge.offsetWidth || 64;
  const vw = window.innerWidth || document.documentElement.clientWidth || 0;
  let left = rect.right - bw - 6;
  let top = rect.top + 6;
  if (vw) left = Math.max(4, Math.min(left, vw - bw - 4));
  left = Math.max(4, left);
  top = Math.max(4, top);
  badge.style.left = `${left}px`;
  badge.style.top = `${top}px`;
}

function hideOverlayBadge() {
  if (overlayBadge) overlayBadge.style.display = 'none';
  if (currentHoverTable) currentHoverTable.classList.remove('tf-highlight');
  currentHoverTable = null;
}

// Delegated hover handler: show the badge over whatever badgeable table is under
// the cursor; keep it while hovering the badge; hide otherwise.
function onDocMouseOver(e) {
  if (overlayBadge && (e.target === overlayBadge || overlayBadge.contains(e.target))) return;
  const table = findEnclosingTable(e.target);
  if (table && !isExcludedTable(table)) showBadgeForTable(table);
  else hideOverlayBadge();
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

  // Show the export badge on hover via event delegation — no DOM mutation of the
  // page's tables, so host-page clicks/layout are never disturbed. This also
  // covers dynamically-added tables for free (no MutationObserver needed).
  document.addEventListener('mouseover', onDocMouseOver, true);
  // The fixed badge would otherwise drift on scroll/resize — just hide it.
  window.addEventListener('scroll', hideOverlayBadge, true);
  window.addEventListener('resize', hideOverlayBadge);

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
  findTables, isExcludedTable, handleTableClick,
  findEnclosingTable, applyVisibilitySettings, SETTINGS_DEFAULTS,
  showBadgeForTable, hideOverlayBadge, getOverlayBadge,
  isGoogleSheetsUrl, showPasteBanner,
};
