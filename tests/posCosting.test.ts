import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { weightedAverageCost, computePurchase, validatePurchaseLine } from '../src/services/pos/costing.ts';

describe('costo promedio ponderado', () => {
  test('promedia existencias y entrada', () => {
    // 10 a $1.000 + 30 a $1.400 → (10.000 + 42.000) / 40 = 1.300
    assert.equal(weightedAverageCost(10, 1000, 30, 1400), 1300);
  });
  test('sin existencias previas toma el costo de la entrada', () => {
    assert.equal(weightedAverageCost(0, 999, 5, 1200), 1200);
    assert.equal(weightedAverageCost(-3, 999, 5, 1200), 1200);
  });
  test('redondea a 4 decimales', () => {
    assert.equal(weightedAverageCost(3, 1000, 1, 1001), 1000.25);
    assert.equal(weightedAverageCost(2, 1, 1, 0), 0.6667);
  });
  test('entrada en cero no cambia el costo', () => {
    assert.equal(weightedAverageCost(5, 800, 0, 2000), 800);
  });
});

describe('totales de compra', () => {
  test('subtotal sin IVA, IVA por línea y total', () => {
    const t = computePurchase([
      { productId: 'a', quantity: 24, unitCost: 1050.42, taxRate: 19 },
      { productId: 'b', quantity: 2.5, unitCost: 3000, taxRate: 0 },
    ]);
    assert.equal(t.lines[0].subtotal, 25210.08);
    assert.equal(t.lines[0].tax, 4789.92);
    assert.equal(t.subtotal, 32710.08);
    assert.equal(t.tax, 4789.92);
    assert.equal(t.total, 37500);
  });
  test('validación de líneas', () => {
    assert.equal(validatePurchaseLine({ productId: 'a', quantity: 1, unitCost: 0, taxRate: 19 }), null);
    assert.ok(validatePurchaseLine({ productId: 'a', quantity: 0, unitCost: 1, taxRate: 19 }));
    assert.ok(validatePurchaseLine({ productId: 'a', quantity: 1, unitCost: -1, taxRate: 19 }));
    assert.ok(validatePurchaseLine({ productId: '', quantity: 1, unitCost: 1, taxRate: 19 }));
  });
});
