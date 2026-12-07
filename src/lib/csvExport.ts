/**
 * Exportación del histórico a CSV (HU-07 T7.3; rangos y granularidad #157).
 *
 * Formato "largo": una fila por variable y punto, con una columna `tipo` que
 * distingue las lecturas por minuto de los promedios por hora, y columnas
 * `minimo`/`maximo` para los promedios (vacías en las lecturas por minuto).
 * `buildHistoryCsv` es puro (no toca el DOM) para probarlo con `node --test`;
 * la descarga real vive en `downloadHistoryCsv`.
 */
import {
  HISTORY_VARIABLES,
  granularityText,
  type HistoryGranularity,
  type HistoryPoint,
  type HistoryRange,
} from './history.ts';

/** Clave numérica de una lectura que se exporta al CSV. */
export type CsvVariableKey =
  | 'airTemp'
  | 'humidity'
  | 'light'
  | 'ph'
  | 'ec'
  | 'solutionTemp'
  | 'tankLevel';

/** Las 7 variables del contrato v0.2 con su etiqueta para el archivo. */
export const CSV_VARIABLES: ReadonlyArray<{ key: CsvVariableKey; label: string }> = [
  { key: 'airTemp', label: 'Temperatura del Aire (°C)' },
  { key: 'humidity', label: 'Humedad Relativa (%)' },
  { key: 'light', label: 'Luz Ambiental (lux)' },
  { key: 'ph', label: 'pH de la Solución' },
  { key: 'ec', label: 'Conductividad (EC) (mS/cm)' },
  { key: 'solutionTemp', label: 'Temp. de la Solución (°C)' },
  { key: 'tankLevel', label: 'Nivel del Tanque (%)' },
];

export const CSV_HISTORY_HEADER = 'fecha,tipo,zona,variable,valor,minimo,maximo';

/** Datos del rango elegido que acompañan al archivo exportado. */
export interface HistoryExportMeta {
  zoneLabel: string;
  range: HistoryRange;
  rangeLabel: string;
  from: Date;
  to: Date;
  granularity: HistoryGranularity;
}

/** Escapa un campo CSV según RFC 4180 (comas, comillas y saltos de línea). */
function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function variableLabel(key: CsvVariableKey): string {
  return CSV_VARIABLES.find((v) => v.key === key)?.label ?? key;
}

/**
 * Genera el CSV con BOM UTF-8 para que Excel reconozca acentos y grados.
 * Solo escribe valores que existen: nunca inventa lecturas. Los puntos son
 * los que ya filtró `fetchHistoryPoints` para el rango elegido.
 */
export function buildHistoryCsv(
  points: ReadonlyArray<HistoryPoint>,
  meta: HistoryExportMeta,
): string {
  const rows: string[] = [CSV_HISTORY_HEADER];
  const tipo = granularityText(meta.granularity);

  for (const point of points) {
    const fecha = new Date(point.t).toISOString();
    for (const variable of HISTORY_VARIABLES) {
      const value = point[variable];
      if (value === undefined) continue;
      const bounds = meta.granularity === 'hourly' ? point.stats?.[variable] : undefined;
      rows.push(
        [
          fecha,
          tipo,
          csvEscape(meta.zoneLabel),
          csvEscape(variableLabel(variable)),
          String(value),
          bounds ? String(bounds.min) : '',
          bounds ? String(bounds.max) : '',
        ].join(','),
      );
    }
  }

  return '\uFEFF' + rows.join('\n');
}

/** Nombre: `greentech_historico_<zona>_<rango>_<AAAA-MM-DD>.csv`. */
export function buildHistoryCsvFilename(meta: HistoryExportMeta, now: Date = new Date()): string {
  const stamp = now.toISOString().slice(0, 10);
  const safeZone =
    meta.zoneLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'zona';
  return `greentech_historico_${safeZone}_${meta.range}_${stamp}.csv`;
}

/** Genera el CSV del rango y dispara su descarga en el navegador. */
export function downloadHistoryCsv(
  points: ReadonlyArray<HistoryPoint>,
  meta: HistoryExportMeta,
): void {
  const blob = new Blob([buildHistoryCsv(points, meta)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildHistoryCsvFilename(meta);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
