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

module.exports = { findTables, injectBadge, BADGE_ATTR };
