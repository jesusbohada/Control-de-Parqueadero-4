import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { computeSale, computeLine, checkPayments, validateLine, roundToPeso, SaleLineInput } from '../src/services/pos/totals.ts';

const line = (o: Partial<SaleLineInput>): SaleLineInput => ({
  productId: 'p', sku: 'S', name: 'Prod', quantity: 1, unitPriceCents: 250000, taxId: 'iva-19', taxRate: 19, ...o,
});

describe('totales de venta (centavos enteros, impuesto incluido)', () => {
  test('una línea con IVA 19 %: base y IVA suman el total exacto', () => {
    const l = computeLine(line({ quantity: 2 }));
    assert.equal(l.totalCents, 500000);
    assert.equal(l.baseCents, 420168);   // 5000 / 1.19 = 4201,68
    assert.equal(l.taxCents, 79832);
    assert.equal(l.baseCents + l.taxCents, l.totalCents);
  });
  test('venta mixta 19 % + 5 % + excluido, resumen por tarifa', () => {
    const t = computeSale([
      line({ unitPriceCents: 300000 }),
      line({ productId: 'b', unitPriceCents: 210000, taxId: 'iva-5', taxRate: 5 }),
      line({ productId: 'c', unitPriceCents: 150000, quantity: 3, taxId: 'iva-0', taxRate: 0 }),
    ]);
    assert.equal(t.totalCents, 300000 + 210000 + 450000);
    assert.equal(t.baseCents + t.taxCents, t.totalCents);
    assert.deepEqual(t.taxes.map(x => [x.rate, x.baseCents, x.taxCents]), [[0, 450000, 0], [5, 200000, 10000], [19, 252101, 47899]]);
  });
  test('cantidades fraccionadas se redondean al peso', () => {
    const l = computeLine(line({ quantity: 0.375, unitPriceCents: 1234500, taxRate: 0, taxId: null }));
    assert.equal(l.grossCents, roundToPeso(1234500 * 0.375)); // 4629,375 → 4629
    assert.equal(l.grossCents, 462900);
  });
  test('descuento de línea y global se suman y no pasan de 100 %', () => {
    const t = computeSale([line({ discountPct: 10 })], 5);
    assert.equal(t.discountCents, 37500);
    assert.equal(t.totalCents, 212500);
    const all = computeSale([line({ discountPct: 80 })], 50);
    assert.equal(all.totalCents, 0);
  });
  test('sin flotantes: 0,1 + 0,2 no rompe', () => {
    const t = computeSale([line({ unitPriceCents: 10, taxRate: 0 }), line({ unitPriceCents: 20, taxRate: 0 })]);
    assert.ok(Number.isInteger(t.totalCents));
  });
  test('validación de líneas', () => {
    assert.equal(validateLine(line({})), null);
    assert.ok(validateLine(line({ quantity: 0 })));
    assert.ok(validateLine(line({ quantity: 1.0001 })));
    assert.ok(validateLine(line({ discountPct: 120 })));
    assert.ok(validateLine(line({ unitPriceCents: 12.5 })));
  });
});

describe('pagos', () => {
  test('efectivo da vueltas', () => {
    assert.deepEqual(checkPayments(1500000, [{ method: 'cash', amountCents: 2000000 }]), { ok: true, paidCents: 2000000, changeCents: 500000 });
  });
  test('pago mixto exacto', () => {
    assert.equal(checkPayments(1500000, [{ method: 'card', amountCents: 1000000 }, { method: 'cash', amountCents: 500000 }]).ok, true);
  });
  test('tarjeta no puede exceder el total', () => {
    assert.equal(checkPayments(1500000, [{ method: 'card', amountCents: 2000000 }]).ok, false);
  });
  test('pago insuficiente o en cero', () => {
    assert.equal(checkPayments(1500000, [{ method: 'cash', amountCents: 1000000 }]).ok, false);
    assert.equal(checkPayments(1500000, [{ method: 'cash', amountCents: 0 }]).ok, false);
  });
});
