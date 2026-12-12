import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { computePeakHourRanges } from '../src/utils/peakHours.ts';

describe('computePeakHourRanges', () => {
  test('sin movimientos devuelve lista vacía', () => {
    const data = [
      { hour: '08:00', total: 0 },
      { hour: '09:00', total: 0 },
    ];
    assert.deepEqual(computePeakHourRanges(data), []);
  });

  test('una sola hora con movimientos devuelve su rango', () => {
    const data = [
      { hour: '08:00', total: 0 },
      { hour: '14:00', total: 5 },
    ];
    assert.deepEqual(computePeakHourRanges(data), ['14:00 - 15:00']);
  });

  test('toma las dos horas con más movimientos en orden cronológico', () => {
    const data = [
      { hour: '08:00', total: 6 },
      { hour: '12:00', total: 2 },
      { hour: '17:00', total: 9 },
    ];
    assert.deepEqual(computePeakHourRanges(data), ['08:00 - 09:00', '17:00 - 18:00']);
  });

  test('fusiona horas pico consecutivas', () => {
    const data = [
      { hour: '08:00', total: 7 },
      { hour: '09:00', total: 10 },
      { hour: '16:00', total: 3 },
    ];
    assert.deepEqual(computePeakHourRanges(data), ['08:00 - 10:00']);
  });

  test('desempata por la hora más temprana', () => {
    const data = [
      { hour: '10:00', total: 4 },
      { hour: '15:00', total: 4 },
      { hour: '18:00', total: 4 },
    ];
    assert.deepEqual(computePeakHourRanges(data), ['10:00 - 11:00', '15:00 - 16:00']);
  });

  test('ignora entradas con hora inválida y soporta cruce de medianoche', () => {
    const data = [
      { hour: 'bad', total: 99 },
      { hour: '23:00', total: 3 },
    ];
    assert.deepEqual(computePeakHourRanges(data), ['23:00 - 00:00']);
  });
});
