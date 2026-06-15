'use strict';

function tableToMatrix(tableEl) {
  const rows = Array.from(tableEl.querySelectorAll('tr'));
  if (!rows.length) return [];
  return rows.map(row =>
    Array.from(row.querySelectorAll('th, td')).map(cell => cell.textContent.trim())
  );
}

module.exports = { tableToMatrix };
