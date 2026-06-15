'use strict';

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

module.exports = { tableToMatrix, matrixToCSV, matrixToTSV };
