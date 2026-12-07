import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toCents, normalizeProductInput, parseProductsCsv, taxIdFromText, splitCsvLine } from '../src/services/pos/catalog.ts';

describe('toCents', () => {
  test('números y textos en formato colombiano', () => {
    assert.equal(toCents(2500), 250000);
    assert.equal(toCents(0.1 + 0.2), 30);
    assert.equal(toCents('2.500'), 250000);
    assert.equal(toCents('1.234.567'), 123456700);
    assert.equal(toCents('1.234,50'), 123450);
    assert.equal(toCents('$ 3.000'), 300000);
    assert.equal(toCents('2500.75'), 250075);
  });
  test('valores inválidos dan NaN', () => {
    assert.ok(Number.isNaN(toCents('abc')));
    assert.ok(Number.isNaN(toCents('')));
    assert.ok(Number.isNaN(toCents(undefined)));
    assert.ok(Number.isNaN(toCents(Infinity)));
  });
});

describe('normalizeProductInput', () => {
  test('producto válido se normaliza', () => {
    const r = normalizeProductInput({ name: ' Agua 600 ml ', sku: 'agu-600', salePrice: '2.500', barcodes: ['770 123', '770123', { barcode: 'caja1', packFactor: 12 }] }, { newId: () => 'p1' });
    assert.ok(r.ok, r.errors.join());
    assert.equal(r.value!.id, 'p1');
    assert.equal(r.value!.name, 'Agua 600 ml');
    assert.equal(r.value!.sku, 'AGU-600');
    assert.equal(r.value!.salePrice, 2500);
    assert.equal(r.value!.unit, 'UND');
    assert.equal(r.value!.productType, 'stock');
    assert.deepEqual(r.value!.barcodes, [{ barcode: '770123', packFactor: 1 }, { barcode: 'CAJA1', packFactor: 12 }]);
  });
  test('faltan nombre y SKU', () => {
    const r = normalizeProductInput({});
    assert.equal(r.ok, false);
    assert.equal(r.errors.length, 2);
  });
  test('precio negativo, factor cero e impuesto desconocido se rechazan', () => {
    const r = normalizeProductInput({ name: 'X', sku: 'X', salePrice: -1, taxId: 'iva-99', barcodes: [{ barcode: 'A', packFactor: 0 }] }, { knownTaxIds: ['iva-19'] });
    assert.equal(r.ok, false);
    assert.equal(r.errors.length, 3);
  });
});

describe('CSV de productos', () => {
  test('separa comillas y separador', () => {
    assert.deepEqual(splitCsvLine('a;"b;c";"d ""e"""', ';'), ['a', 'b;c', 'd "e"']);
  });
  test('impuesto desde texto', () => {
    assert.equal(taxIdFromText('19%'), 'iva-19');
    assert.equal(taxIdFromText('IVA 5'), 'iva-5');
    assert.equal(taxIdFromText('Impoconsumo 8'), 'inc-8');
    assert.equal(taxIdFromText('iva-0'), 'iva-0');
    assert.equal(taxIdFromText(''), null);
  });
  test('lee encabezados en español con punto y coma', () => {
    const csv = '﻿SKU;Nombre;Código de barras;Precio;IVA;Categoría\nAGU1;Agua 600;7701|7702;2.500;19;Bebidas\n\nCHO1;"Chocolatina; grande";;3000;0;Dulces\n';
    const { rows, errors } = parseProductsCsv(csv);
    assert.deepEqual(errors, []);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].line, 2);
    assert.deepEqual(rows[0].data.barcodes, ['7701', '7702']);
    assert.equal(rows[0].data.taxId, 'iva-19');
    assert.equal(rows[0].data.categoryName, 'Bebidas');
    assert.equal(rows[1].data.name, 'Chocolatina; grande');
    assert.equal(rows[1].line, 4);
    const p = normalizeProductInput(rows[0].data);
    assert.ok(p.ok);
    assert.equal(p.value!.salePrice, 2500);
  });
  test('sin columnas obligatorias', () => {
    assert.equal(parseProductsCsv('precio\n100').errors.length, 1);
    assert.equal(parseProductsCsv('').errors.length, 1);
  });
});
