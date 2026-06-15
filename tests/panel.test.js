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
    expect(btns.length).toBe(3);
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

  test('shows preset buttons', () => {
    const presets = shadow.querySelectorAll('.tf-presets .tf-btn');
    expect(presets.length).toBe(5);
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
});
