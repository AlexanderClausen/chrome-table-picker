'use strict';

const { createPanel } = require('./panel');
const { detectLocale, DEFAULT_OUTPUT } = require('./format');
const { tableToMatrix } = require('./export');

const BADGE_ATTR = 'data-tf-injected';

const BADGE_STYLE = `
  .tf-wrap { position: relative; display: inline-block; width: 100%; }
  .tf-badge {
    position: absolute; top: -10px; right: 4px;
    background: #3b82f6; color: #fff;
    font-size: 11px; font-family: sans-serif;
    padding: 2px 8px; border-radius: 10px;
    cursor: pointer; z-index: 9999;
    border: none; box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    transition: background 0.15s;
  }
  .tf-badge:hover { background: #2563eb; }
  .tf-highlight { outline: 2px solid #4ade80 !important; outline-offset: 1px; }
`;

function findTables(root) {
  return Array.from(root.querySelectorAll('table')).filter(t => !t.hasAttribute('data-tf-skip'));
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

function init() {
  // Inject global badge styles
  if (!document.getElementById('tf-global-styles')) {
    const style = document.createElement('style');
    style.id = 'tf-global-styles';
    style.textContent = BADGE_STYLE;
    document.head.appendChild(style);
  }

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
}

// Auto-run as a content script, but never during Jest tests
if (typeof process === 'undefined' || !process.env.JEST_WORKER_ID) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}

module.exports = { findTables, injectBadge, handleTableClick, BADGE_ATTR };
