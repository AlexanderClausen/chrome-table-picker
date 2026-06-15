const {
  findTables, isExcludedTable,
  showBadgeForTable, hideOverlayBadge,
} = require('../src/content');

function makeTable(rows = 2, cols = 2) {
  const table = document.createElement('table');
  for (let r = 0; r < rows; r++) {
    const tr = document.createElement('tr');
    for (let c = 0; c < cols; c++) {
      const td = document.createElement(r === 0 ? 'th' : 'td');
      td.textContent = `r${r}c${c}`;
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }
  return table;
}

describe('findTables', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  test('finds all tables in the document', () => {
    document.body.appendChild(makeTable());
    document.body.appendChild(makeTable());
    expect(findTables(document).length).toBe(2);
  });

  test('returns empty array when no tables', () => {
    expect(findTables(document).length).toBe(0);
  });

  test('excludes tables with data-tf-skip attribute', () => {
    const t = makeTable();
    t.setAttribute('data-tf-skip', '');
    document.body.appendChild(t);
    document.body.appendChild(makeTable());
    expect(findTables(document).length).toBe(1);
  });

  test('excludes layout tables (role=presentation/none)', () => {
    const t = makeTable();
    t.setAttribute('role', 'presentation');
    document.body.appendChild(t);
    document.body.appendChild(makeTable());
    expect(findTables(document).length).toBe(1);
  });
});

describe('isExcludedTable', () => {
  test('excludes data-tf-skip and layout tables, allows normal tables', () => {
    const normal = makeTable();
    expect(isExcludedTable(normal)).toBe(false);

    const skip = makeTable(); skip.setAttribute('data-tf-skip', '');
    expect(isExcludedTable(skip)).toBe(true);

    const presentation = makeTable(); presentation.setAttribute('role', 'presentation');
    expect(isExcludedTable(presentation)).toBe(true);

    const none = makeTable(); none.setAttribute('role', 'none');
    expect(isExcludedTable(none)).toBe(true);
  });
});

describe('overlay badge (no DOM mutation of the page table)', () => {
  afterEach(() => { hideOverlayBadge(); document.body.innerHTML = ''; });

  test('does not wrap or re-parent the table', () => {
    const table = makeTable();
    document.body.appendChild(table);
    const originalParent = table.parentElement;
    showBadgeForTable(table);
    expect(table.parentElement).toBe(originalParent); // table untouched
  });

  test('shows a single shared overlay and highlights the hovered table', () => {
    const t1 = makeTable();
    const t2 = makeTable();
    document.body.appendChild(t1);
    document.body.appendChild(t2);
    showBadgeForTable(t1);
    expect(document.querySelectorAll('.tf-export-overlay').length).toBe(1);
    expect(t1.classList.contains('tf-highlight')).toBe(true);
    // Moving to another table reuses the same badge and moves the highlight
    showBadgeForTable(t2);
    expect(document.querySelectorAll('.tf-export-overlay').length).toBe(1);
    expect(t1.classList.contains('tf-highlight')).toBe(false);
    expect(t2.classList.contains('tf-highlight')).toBe(true);
  });

  test('clicking the overlay opens the panel for the hovered table', () => {
    const table = makeTable(3, 3);
    document.body.appendChild(table);
    showBadgeForTable(table);
    document.querySelector('.tf-export-overlay').click();
    expect(document.body.querySelector('#tf-host')).not.toBeNull();
  });

  test('hideOverlayBadge hides it and clears the highlight', () => {
    const table = makeTable();
    document.body.appendChild(table);
    showBadgeForTable(table);
    hideOverlayBadge();
    expect(document.querySelector('.tf-export-overlay').style.display).toBe('none');
    expect(table.classList.contains('tf-highlight')).toBe(false);
  });
});

const { handleTableClick } = require('../src/content');

describe('handleTableClick', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  afterEach(() => { document.body.innerHTML = ''; });

  test('creates a panel in the document', () => {
    const table = makeTable(3, 3);
    document.body.appendChild(table);
    handleTableClick(table);
    expect(document.body.querySelector('#tf-host')).not.toBeNull();
  });

  test('replaces existing panel when called again', () => {
    const t1 = makeTable(2, 2);
    const t2 = makeTable(2, 2);
    document.body.appendChild(t1);
    document.body.appendChild(t2);
    handleTableClick(t1);
    handleTableClick(t2);
    expect(document.body.querySelectorAll('#tf-host').length).toBe(1);
  });

  test('does not leak outside-click listeners when panels are replaced', () => {
    jest.useFakeTimers();
    const addSpy = jest.spyOn(document, 'addEventListener');
    const removeSpy = jest.spyOn(document, 'removeEventListener');
    const clickListeners = () =>
      addSpy.mock.calls.filter(c => c[0] === 'click').length -
      removeSpy.mock.calls.filter(c => c[0] === 'click').length;

    const t1 = makeTable(2, 2);
    const t2 = makeTable(2, 2);
    document.body.appendChild(t1);
    document.body.appendChild(t2);

    // Open A, then replace with B before A's listener even registers.
    handleTableClick(t1);
    handleTableClick(t2);
    jest.runAllTimers(); // fire the (single) pending 50ms timer

    // Only one outside-click listener should be live (B's); A's pending timer was cancelled.
    expect(clickListeners()).toBe(1);

    // Clicking outside closes the panel and removes the listener — net zero live listeners.
    document.body.click();
    expect(document.body.querySelector('#tf-host')).toBeNull();
    expect(clickListeners()).toBe(0);

    addSpy.mockRestore();
    removeSpy.mockRestore();
    jest.useRealTimers();
  });
});

const { findEnclosingTable, applyVisibilitySettings } = require('../src/content');

describe('findEnclosingTable', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  test('returns the table when given a descendant cell', () => {
    const table = makeTable(2, 2);
    document.body.appendChild(table);
    const cell = table.querySelector('td');
    expect(findEnclosingTable(cell)).toBe(table);
  });

  test('returns the table when given the table itself', () => {
    const table = makeTable();
    document.body.appendChild(table);
    expect(findEnclosingTable(table)).toBe(table);
  });

  test('returns null when not inside a table', () => {
    const div = document.createElement('div');
    document.body.appendChild(div);
    expect(findEnclosingTable(div)).toBeNull();
  });
});

const { isGoogleSheetsUrl, showPasteBanner } = require('../src/content');

describe('isGoogleSheetsUrl', () => {
  test('matches a Google Sheets spreadsheet URL', () => {
    expect(isGoogleSheetsUrl('https://docs.google.com/spreadsheets/d/abc123/edit')).toBe(true);
  });
  test('does not match other Google or arbitrary URLs', () => {
    expect(isGoogleSheetsUrl('https://docs.google.com/document/d/x/edit')).toBe(false);
    expect(isGoogleSheetsUrl('https://example.com/spreadsheets/')).toBe(false);
    expect(isGoogleSheetsUrl('')).toBe(false);
    expect(isGoogleSheetsUrl(undefined)).toBe(false);
  });
});

describe('showPasteBanner', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  test('injects a dismissible paste banner', () => {
    showPasteBanner();
    const bar = document.getElementById('tf-paste-banner');
    expect(bar).not.toBeNull();
    expect(bar.textContent).toMatch(/paste/i);
    bar.querySelector('button').click();
    expect(document.getElementById('tf-paste-banner')).toBeNull();
  });

  test('does not inject a second banner', () => {
    showPasteBanner();
    showPasteBanner();
    expect(document.querySelectorAll('#tf-paste-banner').length).toBe(1);
  });
});

describe('applyVisibilitySettings', () => {
  afterEach(() => {
    document.documentElement.classList.remove('tf-no-badge', 'tf-no-highlight');
  });

  test('adds hide classes when features are disabled', () => {
    applyVisibilitySettings({ tfShowBadge: false, tfShowHighlight: false });
    expect(document.documentElement.classList.contains('tf-no-badge')).toBe(true);
    expect(document.documentElement.classList.contains('tf-no-highlight')).toBe(true);
  });

  test('removes hide classes when features are enabled', () => {
    document.documentElement.classList.add('tf-no-badge', 'tf-no-highlight');
    applyVisibilitySettings({ tfShowBadge: true, tfShowHighlight: true });
    expect(document.documentElement.classList.contains('tf-no-badge')).toBe(false);
    expect(document.documentElement.classList.contains('tf-no-highlight')).toBe(false);
  });
});
