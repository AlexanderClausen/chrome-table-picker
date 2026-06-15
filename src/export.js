'use strict';

const XLSX = require('xlsx');

function tableToMatrix(tableEl) {
  const rows = Array.from(tableEl.querySelectorAll('tr'));
  if (!rows.length) return [];
  return rows.map(row =>
    Array.from(row.querySelectorAll('th, td')).map(cell => cell.textContent.trim())
  );
}

function csvQuote(cell) {
  const s = String(cell);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function matrixToCSV(matrix) {
  // Note: BOM is added at download time, not here, to keep CSV builder pure and testable.
  return matrix.map(row => row.map(csvQuote).join(',')).join('\r\n');
}

function matrixToTSV(matrix) {
  return matrix
    .map(row => row.map(cell => String(cell).replace(/\t/g, ' ')).join('\t'))
    .join('\n');
}

// Expects an already-typed matrix: cells that are JS numbers / Dates are written
// as native numeric / date cells (Excel then renders them in the viewer's own
// locale), and everything else is written as text. No output formatting is applied.
function matrixToXLSX(matrix) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(matrix, { cellDates: true });
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx', cellDates: true });
  // Convert ArrayBuffer to Uint8Array
  return new Uint8Array(buffer);
}

function downloadFile(filename, data, mimeType) {
  const blob = new Blob(
    [typeof data === 'string' ? data : new Uint8Array(data)],
    { type: mimeType }
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Returns the writeText promise directly (no async wrapper) so callers resolve
// on the next microtask without an extra hop. Rejection propagates unchanged.
function copyToClipboard(text) {
  return navigator.clipboard.writeText(text);
}

module.exports = { tableToMatrix, matrixToCSV, matrixToTSV, matrixToXLSX, downloadFile, copyToClipboard };
