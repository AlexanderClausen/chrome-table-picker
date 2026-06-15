'use strict';

// Service worker: provides the "Export this table" right-click menu item.
// The content script tracks which table was right-clicked; on click we message
// the specific frame so it opens the export panel on that table.

const MENU_ID = 'tf-export-table';

function createMenu() {
  // Remove first so reinstall/update doesn't throw "duplicate id".
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Export this table',
      contexts: ['all'],
    });
  });
}

chrome.runtime.onInstalled.addListener(createMenu);
chrome.runtime.onStartup.addListener(createMenu);

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab || tab.id == null) return;
  // Target the exact frame that was right-clicked (handles iframes).
  const options = typeof info.frameId === 'number' ? { frameId: info.frameId } : undefined;
  chrome.tabs.sendMessage(tab.id, { type: 'tf-open-panel' }, options, () => {
    // Swallow "no receiver" errors (e.g. right-click on a page without our content script).
    void chrome.runtime.lastError;
  });
});
