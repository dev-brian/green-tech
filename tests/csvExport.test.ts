import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHistoryCsv,
  buildHistoryCsvFilename,
  CSV_HISTORY_HEADER,
  CSV_VARIABLES,
  type HistoryExportMeta,
} from '../src/lib/csvExport.ts';
import { resolveHistoryRange, type HistoryPoint, type HistoryRange } from '../src/lib/history.ts';

const now = new Date('2026-12-06T18:00:00Z');

function point(iso: string, ph: number, stats?: { min: number; max: number }): HistoryPoint {
  const p: HistoryPoint = { t: Date.parse(iso), ph, airTemp: 24.1 };
  if (stats) p.stats = { ph: stats };
  return p;
}

function meta(range: HistoryRange, granularity: 'minute' | 'hourly'): HistoryExportMeta {
  const r = resolveHistoryRange({ range }, now);
  return {
    zoneLabel: 'Zona 1',
    range,
    rangeLabel: range,
    from: r.from,
    to: r.to,
    granularity,
  };
}

describe('buildHistoryCsv (HU-07 T7.3, #157)', () => {
  it('empieza con BOM UTF-8 y el encabezado con tipo y extremos', () => {
    const csv = buildHistoryCsv([point('2026-12-06T12:00:00Z', 6.1)], meta('24h', 'minute'));
    assert.ok(csv.startsWith('\uFEFF'), 'debe llevar BOM para Excel');
    assert.equal(csv.slice(1).split('\n')[0], CSV_HISTORY_HEADER);
    assert.equal(CSV_HISTORY_HEADER, 'fecha,tipo,zona,variable,valor,minimo,maximo');
  });

  it('escribe una fila por variable de cada punto y dice que son lecturas por minuto', () => {
    const csv = buildHistoryCsv([point('2026-12-06T12:00:00Z', 6.1)], meta('24h', 'minute'));
    const lines = csv.slice(1).split('\n');
    assert.equal(lines.length, 1 + 2); // airTemp y ph
    assert.ok(lines.slice(1).every((l) => l.includes(',minuto,')), 'todas las filas indican el tipo');
    assert.ok(lines.slice(1).every((l) => l.endsWith(',,')), 'sin mínimo ni máximo en lecturas crudas');
    assert.ok(lines.some((l) => l.startsWith('2026-12-06T12:00:00.000Z,minuto,Zona 1,pH de la Solución,6.1')));
  });

  it('en promedios por hora escribe el tipo y las columnas de mínimo y máximo', () => {
    const csv = buildHistoryCsv(
      [point('2026-11-20T04:00:00Z', 6.2, { min: 6.0, max: 6.5 })],
      meta('30d', 'hourly'),
    );
    const line = csv.slice(1).split('\n').find((l) => l.includes('pH de la Solución'))!;
    assert.equal(line, '2026-11-20T04:00:00.000Z,promedio por hora,Zona 1,pH de la Solución,6.2,6,6.5');
  });

  it('exporta solo los puntos del rango elegido', () => {
    const selection = resolveHistoryRange({ range: '24h' }, now);
    const all = [
      point('2026-12-05T12:00:00Z', 6.0), // fuera: más de 24 h
      point('2026-12-06T12:00:00Z', 6.1), // dentro
      point('2026-12-06T17:00:00Z', 6.2), // dentro
    ];
    const inRange = all.filter((p) => p.t >= selection.from.getTime() && p.t <= selection.to.getTime());
    const csv = buildHistoryCsv(inRange, meta('24h', 'minute'));
    assert.equal(inRange.length, 2);
    assert.ok(!csv.includes('2026-12-05T12:00:00.000Z'));
    assert.ok(csv.includes('2026-12-06T12:00:00.000Z'));
    assert.ok(csv.includes('2026-12-06T17:00:00.000Z'));
  });

  it('el rango personalizado fuera de 7 días se exporta por hora con extremos', () => {
    const selection = resolveHistoryRange(
      { range: 'custom', from: new Date('2026-11-20T00:00:00Z'), to: new Date('2026-11-25T00:00:00Z') },
      now,
    );
    const customMeta: HistoryExportMeta = {
      zoneLabel: 'Zona 1',
      range: 'custom',
      rangeLabel: 'Personalizado',
      from: selection.from,
      to: selection.to,
      granularity: selection.granularity,
    };
    const csv = buildHistoryCsv([point('2026-11-22T04:00:00Z', 6.2, { min: 5.8, max: 6.9 })], customMeta);
    assert.ok(csv.includes(',promedio por hora,'));
    assert.ok(csv.includes('6.2,5.8,6.9'));
  });

  it('escapa comas y comillas de la zona (RFC 4180)', () => {
    const escaped = { ...meta('24h', 'minute'), zoneLabel: 'zona "norte", bloque A' };
    const csv = buildHistoryCsv([point('2026-12-06T12:00:00Z', 6.1)], escaped);
    assert.ok(csv.includes('"zona ""norte"", bloque A"'));
  });

  it('con puntos vacíos devuelve solo el encabezado', () => {
    assert.equal(buildHistoryCsv([], meta('24h', 'minute')), '\uFEFF' + CSV_HISTORY_HEADER);
  });

  it('incluye las 7 variables del contrato', () => {
    assert.equal(CSV_VARIABLES.length, 7);
    const all: HistoryPoint = {
      t: Date.parse('2026-12-06T12:00:00Z'),
      airTemp: 24, humidity: 60, light: 100, ph: 6, ec: 2, solutionTemp: 20, tankLevel: 80,
    };
    const lines = buildHistoryCsv([all], meta('24h', 'minute')).slice(1).split('\n');
    assert.equal(lines.length, 8);
  });
});

describe('buildHistoryCsvFilename', () => {
  it('normaliza la zona e incluye el rango y la fecha', () => {
    const name = buildHistoryCsvFilename(meta('30d', 'hourly'), new Date('2026-12-06T05:00:00Z'));
    assert.equal(name, 'greentech_historico_zona_1_30d_2026-12-06.csv');
  });

  it('usa "zona" cuando la etiqueta queda vacía', () => {
    const m = { ...meta('24h', 'minute'), zoneLabel: '·' };
    assert.equal(
      buildHistoryCsvFilename(m, new Date('2026-12-06T05:00:00Z')),
      'greentech_historico_zona_24h_2026-12-06.csv',
    );
  });
});
