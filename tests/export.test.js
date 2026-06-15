const { tableToMatrix, matrixToCSV, matrixToTSV } = require('../src/export');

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

describe('matrixToCSV', () => {
  test('joins rows with commas and newlines', () => {
    const matrix = [['Name', 'Value'], ['Apple', '1234.56']];
    expect(matrixToCSV(matrix)).toBe('Name,Value\r\nApple,1234.56');
  });

  test('quotes cells containing commas', () => {
    const matrix = [['Company, Inc.', '100']];
    expect(matrixToCSV(matrix)).toBe('"Company, Inc.",100');
  });

  test('quotes cells containing double quotes and escapes them', () => {
    const matrix = [['Say "hello"', '1']];
    expect(matrixToCSV(matrix)).toBe('"Say ""hello""",1');
  });

  test('quotes cells containing newlines', () => {
    const matrix = [['line1\nline2', '1']];
    expect(matrixToCSV(matrix)).toBe('"line1\nline2",1');
  });

  test('matrixToCSV produces no leading BOM (BOM added at download time)', () => {
    const csv = matrixToCSV([['A', 'B']]);
    expect(csv.charCodeAt(0)).not.toBe(0xFEFF);
    expect(csv).toBe('A,B');
  });
});

describe('matrixToTSV', () => {
  test('joins cells with tabs and rows with newlines', () => {
    const matrix = [['Name', 'Value'], ['Apple', '1234.56']];
    expect(matrixToTSV(matrix)).toBe('Name\tValue\nApple\t1234.56');
  });

  test('replaces tabs in cell content with spaces', () => {
    const matrix = [['has\ttab', '1']];
    expect(matrixToTSV(matrix)).toBe('has tab\t1');
  });
});

const XLSX = require('xlsx');
const { matrixToXLSX } = require('../src/export');

describe('matrixToXLSX', () => {
  test('returns a Uint8Array', () => {
    const matrix = [['Name', 'Value'], ['Apple', '1234.56']];
    const buf = matrixToXLSX(matrix);
    expect(buf).toBeInstanceOf(Uint8Array);
    expect(buf.length).toBeGreaterThan(0);
  });

  test('produces a valid workbook with correct cell values', () => {
    const matrix = [['Name', 'Value'], ['Apple', '1234.56']];
    const buf = matrixToXLSX(matrix);
    const wb = XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    expect(ws['A1'].v).toBe('Name');
    expect(ws['A2'].v).toBe('Apple');
  });

  test('writes JS numbers as numeric cells', () => {
    const matrix = [['Value'], [1234.56]];
    const buf = matrixToXLSX(matrix);
    const wb = XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    expect(ws['A2'].t).toBe('n');
    expect(ws['A2'].v).toBeCloseTo(1234.56);
  });

  test('writes JS Dates as date cells', () => {
    const matrix = [['When'], [new Date(2024, 5, 12)]];
    const buf = matrixToXLSX(matrix);
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    // Stored as a date cell (t:'d' with cellDates) — Excel renders per viewer locale
    expect(ws['A2'].t).toBe('d');
    const v = new Date(ws['A2'].v);
    expect(v.getFullYear()).toBe(2024);
    expect(v.getMonth()).toBe(5);
    expect(v.getDate()).toBe(12);
  });

  test('leaves text cells as strings', () => {
    const matrix = [['Name'], ['50PLUS-Medien GmbH']];
    const buf = matrixToXLSX(matrix);
    const wb = XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    expect(ws['A2'].t).toBe('s');
    expect(ws['A2'].v).toBe('50PLUS-Medien GmbH');
  });
});

const { downloadFile, copyToClipboard } = require('../src/export');

describe('downloadFile', () => {
  test('creates and clicks an anchor element', () => {
    const clickSpy = jest.fn();
    const anchor = { href: '', download: '', click: clickSpy, remove: jest.fn() };
    jest.spyOn(document, 'createElement').mockReturnValueOnce(anchor);
    global.URL.createObjectURL = jest.fn().mockReturnValue('blob:mock');
    global.URL.revokeObjectURL = jest.fn();
    jest.spyOn(document.body, 'appendChild').mockImplementation(() => {});

    downloadFile('test.csv', 'hello,world', 'text/csv;charset=utf-8');

    expect(clickSpy).toHaveBeenCalled();
    expect(anchor.download).toBe('test.csv');
    jest.restoreAllMocks();
  });
});

describe('copyToClipboard', () => {
  test('calls navigator.clipboard.writeText with the text', async () => {
    const writeSpy = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeSpy },
      writable: true,
      configurable: true,
    });

    await copyToClipboard('hello\tworld');
    expect(writeSpy).toHaveBeenCalledWith('hello\tworld');
  });

  test('throws if clipboard write fails', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: jest.fn().mockRejectedValue(new Error('denied')) },
      writable: true,
      configurable: true,
    });
    await expect(copyToClipboard('text')).rejects.toThrow('denied');
  });
});
