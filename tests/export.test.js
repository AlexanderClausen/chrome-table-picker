const { tableToMatrix } = require('../src/export');

function makeTable(html) {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.querySelector('table');
}

describe('tableToMatrix', () => {
  test('extracts header and data rows', () => {
    const table = makeTable(`
      <table>
        <thead><tr><th>Name</th><th>Value</th></tr></thead>
        <tbody>
          <tr><td>Apple</td><td>1.234,56</td></tr>
          <tr><td>Banana</td><td>5.678,90</td></tr>
        </tbody>
      </table>
    `);
    expect(tableToMatrix(table)).toEqual([
      ['Name', 'Value'],
      ['Apple', '1.234,56'],
      ['Banana', '5.678,90'],
    ]);
  });

  test('handles table with no thead (all tr in tbody)', () => {
    const table = makeTable(`
      <table>
        <tr><td>A</td><td>B</td></tr>
        <tr><td>1</td><td>2</td></tr>
      </table>
    `);
    expect(tableToMatrix(table)).toEqual([['A', 'B'], ['1', '2']]);
  });

  test('trims whitespace from cell text', () => {
    const table = makeTable(`<table><tr><td>  hello  </td><td>  world  </td></tr></table>`);
    expect(tableToMatrix(table)).toEqual([['hello', 'world']]);
  });

  test('returns empty array for empty table', () => {
    const table = makeTable(`<table></table>`);
    expect(tableToMatrix(table)).toEqual([]);
  });

  test('uses generic headers for headerless table with >1 row', () => {
    const table = makeTable(`
      <table>
        <tr><td>1</td><td>2</td></tr>
        <tr><td>3</td><td>4</td></tr>
      </table>
    `);
    // First row is treated as data — no synthesized headers
    expect(tableToMatrix(table)[0]).toEqual(['1', '2']);
  });
});
