const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ExcelJS = require('exceljs');

test('warehouse template has an empty import sheet with supported headers and text identifiers', async () => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path.join(__dirname, '../public/templates/plantilla-almacen-series.xlsx'));
  const sheet = workbook.worksheets[0];
  assert.equal(sheet.name, 'Series');
  assert.deepEqual(sheet.getRow(1).values.slice(1), ['Serie', 'Region', 'Tipo de equipo', 'Orden']);
  sheet.eachRow((row, index) => {
    if (index > 1) assert.equal(row.hasValues, false, 'example records must not be imported');
  });
  for (const cell of ['A2', 'A5001', 'D2', 'D5001']) assert.equal(sheet.getCell(cell).numFmt, '@');
  assert.equal(sheet.getCell('B2').dataValidation.type, 'list');
  assert.equal(sheet.getCell('C2').dataValidation.type, 'list');
  assert.ok(workbook.getWorksheet('Guia'), 'instructions are separate from the import data');
});
