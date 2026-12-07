/**
 * Histórico de lecturas (HU-07 #74, T7.2 #76; rangos y exportación #157).
 *
 * Funciones puras, sin Firebase, para que `node --test` las pruebe sin el SDK
 * del navegador. El acceso a Firestore está en `historyService.ts`.
 *
 * Fuentes acordadas para #157:
 * - 24 h y 7 días: lecturas crudas de `greenhouses/{id}/readings` (por minuto).
 * - 30 días y ciclo completo (hasta 120 días): promedios por hora de
 *   `greenhouses/{id}/readingsHourly` (contrato §2.3).
 * - Personalizado: por minuto si cae en los últimos 7 días, por hora si no.
 */
import type { HydroponicVariable } from './sensorThresholds';

export type HistoryRange = '24h' | '7d' | '30d' | 'cycle' | 'custom';

export const HISTORY_RANGES: { value: HistoryRange; label: string; hours: number }[] = [
  { value: '24h', label: 'Últimas 24 horas', hours: 24 },
  { value: '7d', label: 'Últimos 7 días', hours: 24 * 7 },
  { value: '30d', label: 'Últimos 30 días', hours: 24 * 30 },
  { value: 'cycle', label: 'Ciclo completo', hours: 24 * 120 },
  { value: 'custom', label: 'Personalizado', hours: 0 },
];

/** Tope del histórico (120 días, dependencia #156). */
export const MAX_HISTORY_DAYS = 120;
export const MAX_HISTORY_HOURS = MAX_HISTORY_DAYS * 24;
/** Los últimos 7 días se sirven con lecturas crudas; el resto, por hora. */
export const MINUTE_HISTORY_HOURS = 24 * 7;

/** Las 7 variables, en el mismo orden que el dashboard. */
export const HISTORY_VARIABLES: HydroponicVariable[] = [
  'airTemp',
  'humidity',
  'light',
  'ph',
  'ec',
  'solutionTemp',
  'tankLevel',
];

/** De dónde se leen los datos y con qué granularidad se exportan. */
export type HistorySource = 'readings' | 'readingsHourly';
export type HistoryGranularity = 'minute' | 'hourly';

/** Selección de la UI: un rango fijo o dos fechas elegidas por el usuario. */
export interface HistorySelection {
  range: HistoryRange;
  from?: Date;
  to?: Date;
}

export interface ResolvedHistoryRange {
  from: Date;
  to: Date;
  source: HistorySource;
  granularity: HistoryGranularity;
}

/** Un punto de la gráfica: `t` en milisegundos y el valor de cada variable. */
export type VariableBounds = { min: number; max: number };
export type HistoryPoint = { t: number; stats?: Partial<Record<HydroponicVariable, VariableBounds>> } & Partial<
  Record<HydroponicVariable, number>
>;

/** Máximo de puntos que se dibujan; con más, la línea no se ve mejor y pesa. */
export const MAX_CHART_POINTS = 288;

export function rangeHours(range: HistoryRange): number {
  return HISTORY_RANGES.find((r) => r.value === range)?.hours ?? 24;
}

/** Texto que distingue el CSV/PDF por minuto del de promedios por hora. */
export function granularityText(granularity: HistoryGranularity): string {
  return granularity === 'minute' ? 'minuto' : 'promedio por hora';
}

/** Valida el rango personalizado: fechas reales, ordenadas y de los últimos 120 días. */
export function customRangeError(from: Date, to: Date, now: Date = new Date()): string | null {
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return 'Elige fechas válidas.';
  }
  if (from.getTime() > to.getTime()) {
    return 'La fecha de inicio debe ser anterior a la de fin.';
  }
  const earliest = now.getTime() - MAX_HISTORY_HOURS * 60 * 60 * 1000;
  if (from.getTime() < earliest) {
    return 'La fecha de inicio queda fuera de los últimos 120 días.';
  }
  if (to.getTime() > now.getTime()) {
    return 'La fecha de fin no puede estar en el futuro.';
  }
  return null;
}

/** Resuelve la selección de la UI en fechas, colección y granularidad. */
export function resolveHistoryRange(
  selection: HistorySelection,
  now: Date = new Date(),
): ResolvedHistoryRange {
  if (selection.range === 'custom') {
    const from = selection.from ?? new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const to = selection.to ?? now;
    const error = customRangeError(from, to, now);
    if (error) throw new Error(error);
    // "Por minuto si cae en los últimos 7 días, si no por hora" (#157).
    const minute = from.getTime() >= now.getTime() - MINUTE_HISTORY_HOURS * 60 * 60 * 1000;
    return {
      from,
      to,
      source: minute ? 'readings' : 'readingsHourly',
      granularity: minute ? 'minute' : 'hourly',
    };
  }

  const from = new Date(now.getTime() - rangeHours(selection.range) * 60 * 60 * 1000);
  const hourly = selection.range === '30d' || selection.range === 'cycle';
  return {
    from,
    to: now,
    source: hourly ? 'readingsHourly' : 'readings',
    granularity: hourly ? 'hourly' : 'minute',
  };
}

/** Desde cuándo se piden datos para el rango elegido. */
export function rangeStart(range: HistoryRange, now: Date): Date {
  return resolveHistoryRange({ range }, now).from;
}

/** Acepta Timestamp de Firestore, Date, texto ISO o milisegundos. */
export function toDate(v: unknown): Date | null {
  if (v == null) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === 'object' && 'toDate' in v && typeof (v as { toDate: unknown }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate();
  }
  if (typeof v === 'string' || typeof v === 'number') {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function finite(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Documento de `readings` → punto. Null si no trae fecha. */
export function parseReadingDoc(data: Record<string, unknown>): HistoryPoint | null {
  const date = toDate(data.timestamp);
  if (!date) return null;
  const point: HistoryPoint = { t: date.getTime() };
  for (const v of HISTORY_VARIABLES) {
    // Lecturas viejas guardaban la temperatura del aire como `temperature`.
    const value = finite(data[v] ?? (v === 'airTemp' ? data.temperature : undefined));
    if (value !== undefined) point[v] = value;
  }
  return point;
}

/** Documento de `readingsHourly` → promedio y, si están, mínimo y máximo. */
export function parseHourlyDoc(data: Record<string, unknown>): HistoryPoint | null {
  const date = toDate(data.hour);
  if (!date) return null;
  const point: HistoryPoint = { t: date.getTime() };
  for (const v of HISTORY_VARIABLES) {
    const stats = data[v];
    if (stats && typeof stats === 'object' && 'avg' in stats) {
      const s = stats as { avg: unknown; min?: unknown; max?: unknown };
      const avg = finite(s.avg);
      if (avg === undefined) continue;
      point[v] = avg;
      const min = finite(s.min);
      const max = finite(s.max);
      if (min !== undefined && max !== undefined) {
        point.stats ??= {};
        point.stats[v] = { min, max };
      }
    }
  }
  return point;
}

/** Ordena por fecha y quita puntos repetidos en el mismo instante. */
export function sortPoints(points: HistoryPoint[]): HistoryPoint[] {
  const byTime = new Map<number, HistoryPoint>();
  for (const p of points) byTime.set(p.t, { ...byTime.get(p.t), ...p });
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

/**
 * Reduce la serie a `max` puntos promediando grupos consecutivos.
 * Cada variable se promedia solo con los valores que existen en el grupo;
 * los mínimos y máximos de los promedios se conservan para exportar.
 */
export function downsample(points: HistoryPoint[], max = MAX_CHART_POINTS): HistoryPoint[] {
  if (max < 1 || points.length <= max) return points;
  const size = Math.ceil(points.length / max);
  const out: HistoryPoint[] = [];
  for (let i = 0; i < points.length; i += size) {
    const group = points.slice(i, i + size);
    const point: HistoryPoint = { t: Math.round(group.reduce((s, p) => s + p.t, 0) / group.length) };
    for (const v of HISTORY_VARIABLES) {
      const values = group.map((p) => p[v]).filter((x): x is number => x !== undefined);
      if (values.length > 0) point[v] = values.reduce((s, x) => s + x, 0) / values.length;
      const bounds = group.map((p) => p.stats?.[v]).filter((x): x is VariableBounds => x !== undefined);
      if (bounds.length > 0) {
        point.stats ??= {};
        point.stats[v] = {
          min: Math.min(...bounds.map((b) => b.min)),
          max: Math.max(...bounds.map((b) => b.max)),
        };
      }
    }
    out.push(point);
  }
  return out;
}

/** Valores de una variable en la serie, sin huecos. */
export function seriesValues(points: HistoryPoint[], variable: HydroponicVariable): number[] {
  return points.map((p) => p[variable]).filter((x): x is number => x !== undefined);
}

/**
 * Rango del eje Y: incluye los datos y la banda ideal, para que las líneas de
 * umbral siempre se vean, con un margen de 10 %.
 */
export function yDomain(
  values: number[],
  ideal: { min: number; max: number },
): [number, number] {
  const lo = Math.min(ideal.min, ...values);
  const hi = Math.max(ideal.max, ...values);
  const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.1 || 1;
  return [lo - pad, hi + pad];
}
