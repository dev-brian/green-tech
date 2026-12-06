/**
 * Histórico (HU-07 #74, T7.2 #76; rangos y exportación #157): funciones puras.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  customRangeError,
  downsample,
  granularityText,
  parseHourlyDoc,
  parseReadingDoc,
  rangeStart,
  resolveHistoryRange,
  seriesValues,
  sortPoints,
  yDomain,
  type HistoryPoint,
} from '../src/lib/history.ts';

const fakeTimestamp = (iso: string) => ({ toDate: () => new Date(iso) });
const now = new Date('2026-12-06T18:00:00Z');

describe('Histórico (T7.2 #76)', () => {
  it('calcula el inicio de 24 h y 7 días', () => {
    assert.equal(rangeStart('24h', now).toISOString(), '2026-12-05T18:00:00.000Z');
    assert.equal(rangeStart('7d', now).toISOString(), '2026-11-29T18:00:00.000Z');
  });

  it('lee una lectura cruda con Timestamp y acepta el campo viejo temperature', () => {
    const p = parseReadingDoc({
      zoneId: 'zona-1',
      timestamp: fakeTimestamp('2026-12-06T10:00:00Z'),
      temperature: 24.5,
      ph: 6.1,
      ec: '2.3',
      light: 'n/a',
    });
    assert.deepEqual(p, { t: Date.parse('2026-12-06T10:00:00Z'), airTemp: 24.5, ph: 6.1, ec: 2.3 });
  });

  it('descarta lecturas sin fecha', () => {
    assert.equal(parseReadingDoc({ ph: 6 }), null);
    assert.equal(parseHourlyDoc({ ph: { avg: 6 } }), null);
  });

  it('usa el promedio de cada variable en readingsHourly y conserva mínimo y máximo', () => {
    const p = parseHourlyDoc({
      zoneId: 'zona-1',
      hour: fakeTimestamp('2026-12-06T04:00:00Z'),
      count: 12,
      ph: { avg: 6.2, min: 6.0, max: 6.5 },
      tankLevel: { avg: 80, min: 79, max: 81 },
      humidity: { min: 50 },
    });
    assert.deepEqual(p, {
      t: Date.parse('2026-12-06T04:00:00Z'),
      ph: 6.2,
      tankLevel: 80,
      stats: { ph: { min: 6.0, max: 6.5 }, tankLevel: { min: 79, max: 81 } },
    });
  });

  it('ordena por fecha y une puntos del mismo instante', () => {
    const sorted = sortPoints([
      { t: 3, ph: 6 },
      { t: 1, ph: 5 },
      { t: 3, ec: 2 },
    ]);
    assert.deepEqual(sorted, [{ t: 1, ph: 5 }, { t: 3, ph: 6, ec: 2 }]);
  });

  it('reduce la serie promediando grupos y sin inventar valores', () => {
    const points: HistoryPoint[] = Array.from({ length: 10 }, (_, i) => ({ t: i * 10, ph: i, ...(i < 4 ? { ec: 2 } : {}) }));
    const out = downsample(points, 5);
    assert.equal(out.length, 5);
    assert.deepEqual(out[0], { t: 5, ph: 0.5, ec: 2 });
    assert.deepEqual(out[4], { t: 85, ph: 8.5 });
    assert.equal(downsample(points, 20), points);
  });

  it('al reducir promedios por hora conserva el mínimo y el máximo del grupo', () => {
    const points: HistoryPoint[] = [
      { t: 1000, ph: 6.0, stats: { ph: { min: 5.5, max: 6.5 } } },
      { t: 2000, ph: 6.2, stats: { ph: { min: 5.9, max: 7.1 } } },
    ];
    const out = downsample(points, 1);
    assert.equal(out[0].ph, 6.1);
    assert.deepEqual(out[0].stats?.ph, { min: 5.5, max: 7.1 });
  });

  it('el eje Y incluye la banda ideal aunque los datos estén dentro', () => {
    const [lo, hi] = yDomain([6.0, 6.1], { min: 5.5, max: 6.5 });
    assert.ok(lo < 5.5 && hi > 6.5);
    const [lo2, hi2] = yDomain([7.4], { min: 5.5, max: 6.5 });
    assert.ok(hi2 > 7.4 && lo2 < 5.5);
    assert.deepEqual(seriesValues([{ t: 1, ph: 6 }, { t: 2 }], 'ph'), [6]);
  });
});

describe('Rangos del histórico (#157)', () => {
  it('24 h y 7 días leen lecturas crudas por minuto', () => {
    const day = resolveHistoryRange({ range: '24h' }, now);
    assert.equal(day.source, 'readings');
    assert.equal(day.granularity, 'minute');
    assert.equal(day.from.toISOString(), '2026-12-05T18:00:00.000Z');

    const week = resolveHistoryRange({ range: '7d' }, now);
    assert.equal(week.source, 'readings');
    assert.equal(week.granularity, 'minute');
    assert.equal(week.from.toISOString(), '2026-11-29T18:00:00.000Z');
  });

  it('30 días y ciclo completo leen promedios por hora; el ciclo llega a 120 días', () => {
    const month = resolveHistoryRange({ range: '30d' }, now);
    assert.equal(month.source, 'readingsHourly');
    assert.equal(month.granularity, 'hourly');
    assert.equal(month.from.toISOString(), '2026-11-06T18:00:00.000Z');

    const cycle = resolveHistoryRange({ range: 'cycle' }, now);
    assert.equal(cycle.source, 'readingsHourly');
    assert.equal(cycle.granularity, 'hourly');
    assert.equal(cycle.from.toISOString(), '2026-08-08T18:00:00.000Z');
    assert.equal(rangeStart('cycle', now).toISOString(), cycle.from.toISOString());
  });

  it('el rango personalizado es por minuto dentro de los 7 días y por hora fuera', () => {
    const recent = resolveHistoryRange(
      { range: 'custom', from: new Date('2026-12-04T00:00:00Z'), to: new Date('2026-12-05T00:00:00Z') },
      now,
    );
    assert.equal(recent.granularity, 'minute');
    assert.equal(recent.source, 'readings');
    assert.equal(recent.to.toISOString(), '2026-12-05T00:00:00.000Z');

    const old = resolveHistoryRange(
      { range: 'custom', from: new Date('2026-11-20T00:00:00Z'), to: new Date('2026-11-25T00:00:00Z') },
      now,
    );
    assert.equal(old.granularity, 'hourly');
    assert.equal(old.source, 'readingsHourly');
  });

  it('rechaza fechas fuera de los 120 días, invertidas o en el futuro', () => {
    assert.match(
      customRangeError(new Date('2026-07-01T00:00:00Z'), new Date('2026-12-01T00:00:00Z'), now) ?? '',
      /120 días/,
    );
    assert.match(
      customRangeError(new Date('2026-12-05T00:00:00Z'), new Date('2026-12-01T00:00:00Z'), now) ?? '',
      /anterior/,
    );
    assert.match(
      customRangeError(new Date('2026-12-05T00:00:00Z'), new Date('2026-12-07T00:00:00Z'), now) ?? '',
      /futuro/,
    );
    assert.equal(customRangeError(new Date('bad'), new Date('2026-12-05T00:00:00Z'), now) !== null, true);
    assert.throws(
      () => resolveHistoryRange({ range: 'custom', from: new Date('2026-07-01T00:00:00Z'), to: new Date('2026-12-01T00:00:00Z') }, now),
      /120 días/,
    );
  });

  it('el texto distingue minuto de promedio por hora', () => {
    assert.equal(granularityText('minute'), 'minuto');
    assert.equal(granularityText('hourly'), 'promedio por hora');
  });
});
