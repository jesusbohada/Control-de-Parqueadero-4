import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { validateMovement, countDelta, nextBalance, isLowStock, balancesFromLedger } from '../src/services/pos/stock.ts';

describe('reglas de inventario', () => {
  test('signo obligatorio por tipo de movimiento', () => {
    assert.equal(validateMovement('venta', -2), null);
    assert.ok(validateMovement('venta', 2));
    assert.equal(validateMovement('compra', 5), null);
    assert.ok(validateMovement('compra', -5));
    assert.equal(validateMovement('ajuste', -1), null);
    assert.equal(validateMovement('ajuste', 1), null);
    assert.ok(validateMovement('conteo', 0));
    assert.ok(validateMovement('ajuste', 0.0001));
    assert.ok(validateMovement('magia' as any, 1));
  });
  test('conteo físico registra la diferencia', () => {
    assert.equal(countDelta(10, 7), -3);
    assert.equal(countDelta(-2, 5), 7);
    assert.equal(countDelta(1.1, 1.3), 0.2);
  });
  test('saldo negativo solo cuando se permite', () => {
    assert.equal(nextBalance(2, -3, true), -1);
    assert.equal(nextBalance(2, -3, false), null);
    assert.equal(nextBalance(0.1, 0.2, false), 0.3);
  });
  test('alerta de mínimo', () => {
    assert.equal(isLowStock(5, 5), true);
    assert.equal(isLowStock(6, 5), false);
    assert.equal(isLowStock(0, 0), false);
  });
  test('saldos = suma del libro', () => {
    const m = balancesFromLedger([
      { productId: 'a', warehouseId: 'w', quantity: 10 },
      { productId: 'a', warehouseId: 'w', quantity: -3.5 },
      { productId: 'b', warehouseId: 'w', quantity: 1 },
    ]);
    assert.equal(m.get('a|w'), 6.5);
    assert.equal(m.get('b|w'), 1);
  });
});
