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
