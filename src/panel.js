'use strict';

const panelCSS = require('./panel.css');
const { DEFAULT_OUTPUT } = require('./format');

function createPanel(anchorEl, matrix, detectedLocale) {
  // --- State ---
  let outputSettings = { ...DEFAULT_OUTPUT };
  let inputLocale = detectedLocale;
  let currentTab = 'preview';

  // Load persisted output settings
  chrome.storage.sync.get(['tfOutputSettings'], (result) => {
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

  document.body.appendChild(host);
  positionPanel(host, anchorEl);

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

  // Stub bodies — filled in Task 12 and 13
  function renderPreviewTab() {
    const div = document.createElement('div');
    div.textContent = 'Preview tab';
    return div;
  }

  function renderFormatTab() {
    const div = document.createElement('div');
    div.textContent = 'Format tab';
    return div;
  }

  function renderExportTab() {
    const div = document.createElement('div');
    div.textContent = 'Export tab';
    return div;
  }

  function switchTab(tab) {
    currentTab = tab;
    render();
  }

  function destroy() {
    host.remove();
  }

  render();

  return { destroy, switchTab };
}

function positionPanel(host, anchorEl) {
  const rect = anchorEl.getBoundingClientRect();
  host.style.position = 'fixed';
  host.style.top = `${rect.top}px`;
  host.style.left = `${rect.right + 8}px`;
  host.style.zIndex = '2147483647';
}

module.exports = { createPanel };
