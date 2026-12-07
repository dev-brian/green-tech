import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHistoryPdfFilename,
  buildPdfSummary,
  formatPointsRange,
} from '../src/lib/pdfExport.ts';
import { resolveHistoryRange, type HistoryExportMeta, type HistoryPoint, type HistoryRange } from '../src/lib/history.ts';

const now = new Date('2026-12-06T18:00:00Z');

function makePoint(iso: string, overrides: Partial<HistoryPoint> = {}): HistoryPoint {
  return {
    t: Date.parse(iso),
    airTemp: 24.1,
    humidity: 68,
    light: 32000,
    ph: 6.1,
    ec: 2.4,
    solutionTemp: 21.5,
    tankLevel: 84,
    ...overrides,
  };
}

function meta(range: HistoryRange): HistoryExportMeta {
  const r = resolveHistoryRange({ range }, now);
  return {
    zoneLabel: 'Zona 1',
    range,
    rangeLabel: range,
    from: r.from,
    to: r.to,
    granularity: r.granularity,
  };
}

describe('buildPdfSummary (HU-07 T7.4, #157)', () => {
  it('devuelve una fila por cada una de las 7 variables', () => {
    const rows = buildPdfSummary([makePoint('2026-12-06T12:00:00Z')]);
    assert.equal(rows.length, 7);
    assert.deepEqual(
      rows.map((r) => r.label),
      [
        'Temperatura del Aire (°C)',
        'Humedad Relativa (%)',
        'Luz Ambiental (lux)',
        'pH de la Solución',
        'Conductividad (EC) (mS/cm)',
        'Temp. de la Solución (°C)',
        'Nivel del Tanque (%)',
      ],
    );
  });

  it('calcula promedio, mínimo y máximo redondeados a 1 decimal', () => {
    const rows = buildPdfSummary([
      makePoint('2026-12-06T10:00:00Z', { ph: 6.0 }),
      makePoint('2026-12-06T11:00:00Z', { ph: 7.0 }),
      makePoint('2026-12-06T12:00:00Z', { ph: 6.55 }),
    ]);
    const ph = rows.find((r) => r.label === 'pH de la Solución')!;
    assert.equal(ph.avg, 6.5); // (6+7+6.55)/3 = 6.516…
    assert.equal(ph.min, 6);
    assert.equal(ph.max, 7);
  });

  it('en promedios por hora usa los mínimos y máximos reales de cada hora', () => {
    const rows = buildPdfSummary([
      makePoint('2026-11-20T04:00:00Z', { ph: 6.2, stats: { ph: { min: 5.5, max: 7.5 } } }),
      makePoint('2026-11-20T05:00:00Z', { ph: 6.4, stats: { ph: { min: 5.9, max: 6.8 } } }),
    ]);
    const ph = rows.find((r) => r.label === 'pH de la Solución')!;
    assert.equal(ph.avg, 6.3);
    assert.equal(ph.min, 5.5);
    assert.equal(ph.max, 7.5);
  });

  it('el resumen se calcula solo con los puntos del rango elegido', () => {
    const selection = resolveHistoryRange({ range: '24h' }, now);
    const all = [
      makePoint('2026-12-05T12:00:00Z', { ph: 1 }),
      makePoint('2026-12-06T12:00:00Z', { ph: 6 }),
      makePoint('2026-12-06T17:00:00Z', { ph: 8 }),
    ];
    const inRange = all.filter((p) => p.t >= selection.from.getTime() && p.t <= selection.to.getTime());
    const ph = buildPdfSummary(inRange).find((r) => r.label === 'pH de la Solución')!;
    assert.equal(inRange.length, 2);
    assert.equal(ph.avg, 7);
    assert.equal(ph.min, 6);
    assert.equal(ph.max, 8);
  });

  it('con puntos vacíos devuelve ninguna fila', () => {
    assert.deepEqual(buildPdfSummary([]), []);
  });
});

describe('buildHistoryPdfFilename', () => {
  it('normaliza la zona, incluye el rango y usa extensión .pdf', () => {
    const m = { ...meta('24h'), zoneLabel: 'Zona 1 · Lechuga NFT' };
    assert.equal(
      buildHistoryPdfFilename(m, new Date('2026-12-06T05:00:00Z')),
      'greentech_historico_zona_1_lechuga_nft_24h_2026-12-06.pdf',
    );
  });

  it('usa "zona" cuando la etiqueta queda vacía', () => {
    const m = { ...meta('cycle'), zoneLabel: '·' };
    assert.equal(
      buildHistoryPdfFilename(m, new Date('2026-12-06T05:00:00Z')),
      'greentech_historico_zona_cycle_2026-12-06.pdf',
    );
  });
});

describe('formatPointsRange', () => {
  it('muestra el primer y último timestamp de los puntos', () => {
    const range = formatPointsRange([
      makePoint('2026-12-05T08:00:00Z'),
      makePoint('2026-12-06T14:30:00Z'),
      makePoint('2026-12-06T10:00:00Z'),
    ]);
    assert.ok(range.includes('–'), 'usa el separador de rango');
    assert.match(range, /5.?dic/i);
    assert.match(range, /6.?dic/i);
  });

  it('con puntos vacíos devuelve un guion', () => {
    assert.equal(formatPointsRange([]), '—');
  });
});
