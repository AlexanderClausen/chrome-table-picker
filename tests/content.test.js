const { findTables, injectBadge, BADGE_ATTR } = require('../src/content');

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
});

describe('injectBadge', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  test('wraps table in a relative-position wrapper', () => {
    const table = makeTable();
    document.body.appendChild(table);
    injectBadge(table, () => {});
    expect(table.parentElement.classList.contains('tf-wrap')).toBe(true);
  });

  test('adds a badge element inside the wrapper', () => {
    const table = makeTable();
    document.body.appendChild(table);
    injectBadge(table, () => {});
    expect(table.parentElement.querySelector('.tf-badge')).not.toBeNull();
  });

  test('does not inject badge twice on same table', () => {
    const table = makeTable();
    document.body.appendChild(table);
    const cb = jest.fn();
    injectBadge(table, cb);
    injectBadge(table, cb);
    expect(table.parentElement.querySelectorAll('.tf-badge').length).toBe(1);
  });

  test('calls callback when badge is clicked', () => {
    const table = makeTable();
    document.body.appendChild(table);
    const cb = jest.fn();
    injectBadge(table, cb);
    table.parentElement.querySelector('.tf-badge').click();
    expect(cb).toHaveBeenCalledWith(table);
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
});
