const { createPanel } = require('../src/panel');

function makeAnchor() {
  const el = document.createElement('div');
  el.style.position = 'absolute';
  el.style.top = '100px';
  el.style.left = '200px';
  document.body.appendChild(el);
  return el;
}

const MATRIX = [['Name', 'Value'], ['Apple', '1.234,56'], ['Banana', '5.678,90']];

describe('createPanel', () => {
  let panel;

  afterEach(() => {
    if (panel) { panel.destroy(); panel = null; }
    document.body.innerHTML = '';
  });

  test('appends a host element to document.body', () => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    expect(document.body.querySelector('#tf-host')).not.toBeNull();
  });

  test('host has a shadow root', () => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    const host = document.body.querySelector('#tf-host');
    expect(host.shadowRoot).not.toBeNull();
  });

  test('destroy removes the host element', () => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    panel.destroy();
    panel = null;
    expect(document.body.querySelector('#tf-host')).toBeNull();
  });

  test('renders Preview tab by default', () => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    const shadow = document.body.querySelector('#tf-host').shadowRoot;
    const activeTab = shadow.querySelector('.tf-tab.active');
    expect(activeTab.textContent).toMatch(/Preview/i);
  });

  test('switchTab changes active tab', () => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    panel.switchTab('format');
    const shadow = document.body.querySelector('#tf-host').shadowRoot;
    const activeTab = shadow.querySelector('.tf-tab.active');
    expect(activeTab.textContent).toMatch(/Format/i);
  });
});

describe('Preview tab content', () => {
  let panel, shadow;

  beforeEach(() => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    shadow = document.body.querySelector('#tf-host').shadowRoot;
  });

  afterEach(() => { panel.destroy(); document.body.innerHTML = ''; });

  test('shows table preview with first 3 rows', () => {
    const rows = shadow.querySelectorAll('.tf-preview-wrap tr');
    expect(rows.length).toBeGreaterThanOrEqual(2); // header + at least 1 data row
  });

  test('shows detected locale badge', () => {
    expect(shadow.querySelector('.tf-locale-badge').textContent).toMatch(/german/i);
  });

  test('shows quick export buttons', () => {
    const btns = shadow.querySelectorAll('.tf-quick-export .tf-btn');
    expect(btns.length).toBe(4);
  });
});

describe('Preview display settings', () => {
  afterEach(() => { document.body.innerHTML = ''; jest.restoreAllMocks(); });

  function dataRowCount(shadow) {
    // Count preview rows excluding the header (th) row and any "+ more" row.
    const rows = Array.from(shadow.querySelectorAll('.tf-preview-wrap tr'));
    return rows.filter(tr => tr.querySelector('td') && !tr.textContent.includes('more rows')).length;
  }

  test('honours tfPreviewRows from settings', () => {
    chrome.storage.sync.get.mockImplementationOnce((keys, cb) => cb({ tfPreviewRows: 1 }));
    const panel = createPanel(makeAnchor(), MATRIX, 'german');
    const shadow = document.body.querySelector('#tf-host').shadowRoot;
    expect(dataRowCount(shadow)).toBe(1); // MATRIX has 2 data rows; only 1 shown
    expect(shadow.querySelector('.tf-preview-wrap').textContent).toContain('more rows');
    panel.destroy();
  });

  test('"more rows" expander reveals the next page of rows', () => {
    const big = [['H1', 'H2']];
    for (let i = 1; i <= 10; i++) big.push([`a${i}`, `b${i}`]);
    chrome.storage.sync.get.mockImplementationOnce((keys, cb) => cb({ tfPreviewRows: 3 }));
    const panel = createPanel(makeAnchor(), big, 'international');
    const shadow = document.body.querySelector('#tf-host').shadowRoot;
    expect(dataRowCount(shadow)).toBe(3); // first page
    shadow.querySelector('.tf-more').click();
    const after = document.body.querySelector('#tf-host').shadowRoot;
    expect(dataRowCount(after)).toBe(6); // +3 more
    after.querySelector('.tf-more').click();
    expect(dataRowCount(document.body.querySelector('#tf-host').shadowRoot)).toBe(9);
    panel.destroy();
  });

  test('expander disappears once all rows are shown', () => {
    const big = [['H1']];
    for (let i = 1; i <= 4; i++) big.push([`r${i}`]);
    chrome.storage.sync.get.mockImplementationOnce((keys, cb) => cb({ tfPreviewRows: 3 }));
    const panel = createPanel(makeAnchor(), big, 'international');
    let shadow = document.body.querySelector('#tf-host').shadowRoot;
    expect(dataRowCount(shadow)).toBe(3);
    shadow.querySelector('.tf-more').click(); // reveal remaining 1 (3+3 caps at 4)
    shadow = document.body.querySelector('#tf-host').shadowRoot;
    expect(dataRowCount(shadow)).toBe(4);
    expect(shadow.querySelector('.tf-more')).toBeNull(); // nothing left to show
    panel.destroy();
  });

  test('preview shows raw input by default', () => {
    const panel = createPanel(makeAnchor(), MATRIX, 'german');
    const shadow = document.body.querySelector('#tf-host').shadowRoot;
    expect(shadow.querySelector('.tf-preview-wrap').textContent).toContain('1.234,56');
    panel.destroy();
  });

  test('preview shows normalized output when tfPreviewFormat is output', () => {
    chrome.storage.sync.get.mockImplementationOnce((keys, cb) => cb({ tfPreviewFormat: 'output' }));
    const panel = createPanel(makeAnchor(), MATRIX, 'german');
    const shadow = document.body.querySelector('#tf-host').shadowRoot;
    const text = shadow.querySelector('.tf-preview-wrap').textContent;
    expect(text).toContain('1234.56'); // German 1.234,56 → international 1234.56
    expect(text).not.toContain('1.234,56');
    panel.destroy();
  });

  test('applies configured popup width', () => {
    chrome.storage.sync.get.mockImplementationOnce((keys, cb) => cb({ tfPanelWidth: 420 }));
    const panel = createPanel(makeAnchor(), MATRIX, 'german');
    const shadow = document.body.querySelector('#tf-host').shadowRoot;
    expect(shadow.querySelector('.tf-panel').style.width).toBe('420px');
    panel.destroy();
  });
});

describe('Format tab content', () => {
  let panel, shadow;

  beforeEach(() => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    panel.switchTab('format');
    shadow = document.body.querySelector('#tf-host').shadowRoot;
  });

  afterEach(() => { panel.destroy(); document.body.innerHTML = ''; });

  test('shows preset buttons (5 locales + custom)', () => {
    const presets = shadow.querySelectorAll('.tf-presets .tf-btn');
    expect(presets.length).toBe(6);
  });

  test('individual output controls are hidden until Custom is selected', () => {
    // Default output is the International preset → controls collapsed
    expect(shadow.querySelector('.tf-controls')).toBeNull();
    shadow.querySelector('[data-preset="custom"]').click();
    const after = document.body.querySelector('#tf-host').shadowRoot;
    expect(after.querySelector('.tf-controls')).not.toBeNull();
  });

  test('input has an Edit button that reveals input controls', () => {
    expect(shadow.querySelector('[data-edit-input]')).not.toBeNull();
    // No input controls until Edit is clicked (Custom not selected either)
    expect(shadow.querySelector('.tf-controls')).toBeNull();
    shadow.querySelector('[data-edit-input]').click();
    const after = document.body.querySelector('#tf-host').shadowRoot;
    expect(after.querySelector('.tf-controls')).not.toBeNull();
  });

  test('shows transform preview', () => {
    expect(shadow.querySelector('.tf-transform-preview')).not.toBeNull();
  });

  test('clicking a preset updates active state', () => {
    const germanBtn = Array.from(shadow.querySelectorAll('.tf-presets .tf-btn'))
      .find(b => b.dataset.preset === 'german');
    germanBtn.click();
    expect(germanBtn.classList.contains('active')).toBe(true);
  });

  test('saves to chrome.storage.sync when preset clicked', () => {
    const btn = shadow.querySelector('[data-preset="german"]');
    btn.click();
    expect(chrome.storage.sync.set).toHaveBeenCalled();
  });

  test('input Edit reveals the same presets plus a return-to-auto button', () => {
    shadow.querySelector('[data-edit-input]').click();
    const after = document.body.querySelector('#tf-host').shadowRoot;
    expect(after.querySelectorAll('[data-input-preset]').length).toBe(5);
    expect(after.querySelector('[data-input-reset]')).not.toBeNull();
  });

  test('return-to-auto resets an edited input back to the detected locale', () => {
    shadow.querySelector('[data-edit-input]').click();
    let after = document.body.querySelector('#tf-host').shadowRoot;
    // Override input to english, then reset
    after.querySelector('[data-input-preset="english"]').click();
    after = document.body.querySelector('#tf-host').shadowRoot;
    expect(after.querySelector('.tf-locale-badge').textContent).toMatch(/custom/i);
    after.querySelector('[data-input-reset]').click();
    after = document.body.querySelector('#tf-host').shadowRoot;
    expect(after.querySelector('.tf-locale-badge').textContent).toMatch(/german.*auto-detected/i);
  });
});

describe('Export tab actions', () => {
  let panel, shadow;

  beforeEach(() => {
    jest.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    jest.spyOn(document.body, 'appendChild').mockImplementation(el => {
      if (el.tagName === 'A') el.click = jest.fn();
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: jest.fn().mockResolvedValue(undefined) },
      writable: true, configurable: true,
    });

    panel = createPanel(makeAnchor(), MATRIX, 'german');
    panel.switchTab('export');
    shadow = document.body.querySelector('#tf-host').shadowRoot;
  });

  afterEach(() => { panel.destroy(); document.body.innerHTML = ''; jest.restoreAllMocks(); });

  test('shows four export buttons', () => {
    const btns = shadow.querySelectorAll('.tf-export-btn');
    expect(btns.length).toBe(4);
  });

  test('CSV button triggers downloadFile', () => {
    const csvBtn = shadow.querySelector('.tf-export-btn.csv');
    csvBtn.click();
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  test('XLSX button triggers downloadFile', () => {
    const xlsxBtn = shadow.querySelector('.tf-export-btn.xlsx');
    xlsxBtn.click();
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  test('Copy button calls clipboard.writeText', async () => {
    const copyBtn = shadow.querySelector('.tf-export-btn.copy');
    copyBtn.click();
    await Promise.resolve(); // flush microtasks
    expect(navigator.clipboard.writeText).toHaveBeenCalled();
  });

  test('shows success feedback after copy', async () => {
    const copyBtn = shadow.querySelector('.tf-export-btn.copy');
    copyBtn.click();
    await Promise.resolve();
    const feedback = shadow.querySelector('.tf-feedback');
    expect(feedback.classList.contains('success')).toBe(true);
  });

  test('Google Sheets button copies the data and opens a new sheet', async () => {
    const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
    const gsBtn = shadow.querySelector('.tf-export-btn.gsheet');
    gsBtn.click();
    await Promise.resolve();
    expect(navigator.clipboard.writeText).toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalledWith('https://sheets.new', '_blank', 'noopener');
    openSpy.mockRestore();
  });
});
