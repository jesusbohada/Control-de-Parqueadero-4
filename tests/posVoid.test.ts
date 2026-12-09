import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { netByMethod, cleanVoidReason } from '../src/services/pos/totals.ts';

describe('lo que una venta deja en caja por medio de pago', () => {
  test('al efectivo se le restan las vueltas', () => {
    assert.deepEqual(netByMethod([{ method: 'cash', amount: 20000 }], 3500), { cash: 16500 });
  });
  test('pago mixto: cada medio por separado', () => {
    assert.deepEqual(
      netByMethod([{ method: 'cash', amount: 10000 }, { method: 'card', amount: 7500.5 }, { method: 'cash', amount: 2000 }], 500),
      { cash: 11500, card: 7500.5 },
    );
  });
  test('un medio que queda en cero no aparece', () => {
    assert.deepEqual(netByMethod([{ method: 'cash', amount: 1000 }, { method: 'nequi', amount: 4000 }], 1000), { nequi: 4000 });
  });
  test('sin decimales flotantes', () => {
    assert.deepEqual(netByMethod([{ method: 'cash', amount: 0.1 }, { method: 'cash', amount: 0.2 }], 0), { cash: 0.3 });
  });
});

describe('motivo de anulación', () => {
  test('obligatorio y con al menos 5 caracteres', () => {
    assert.equal(cleanVoidReason(''), null);
    assert.equal(cleanVoidReason('   ab  '), null);
    assert.equal(cleanVoidReason(undefined), null);
  });
  test('limpia espacios y recorta a 200', () => {
    assert.equal(cleanVoidReason('  cliente   desistió  '), 'cliente desistió');
    assert.equal(cleanVoidReason('x'.repeat(300))!.length, 200);
  });
});
