/**
 * Lectura del histórico en Firestore (T7.2 #76; rangos de #157).
 * Las funciones puras están en `history.ts`.
 */
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  downsample,
  parseHourlyDoc,
  parseReadingDoc,
  resolveHistoryRange,
  sortPoints,
  type HistoryPoint,
  type HistorySelection,
} from './history';

/**
 * Tope de lecturas crudas para 7 días. Con el cron cada 5 min son 2016; el
 * tope solo importa si alguien deja el simulador local enviando más rápido.
 */
const MAX_MINUTE_DOCS = 7 * 24 * 12 * 2;

/**
 * Puntos reales del rango elegido, sin reducir: la exportación debe incluir
 * todos los datos, no solo los que se dibujan en la gráfica.
 */
export async function fetchHistoryPoints(
  greenhouseId: string,
  zoneId: string,
  selection: HistorySelection,
  now: Date = new Date(),
): Promise<HistoryPoint[]> {
  const { from, to, source } = resolveHistoryRange(selection, now);
  const field = source === 'readingsHourly' ? 'hour' : 'timestamp';
  const fromTs = Timestamp.fromDate(from);
  const toTs = Timestamp.fromDate(to);

  if (source === 'readingsHourly') {
    const snap = await getDocs(
      query(
        collection(db, 'greenhouses', greenhouseId, 'readingsHourly'),
        where('zoneId', '==', zoneId),
        where(field, '>=', fromTs),
        where(field, '<=', toTs),
        orderBy(field, 'asc'),
      ),
    );
    return sortPoints(
      snap.docs.map((d) => parseHourlyDoc(d.data())).filter((p): p is HistoryPoint => p !== null),
    );
  }

  // Lecturas crudas: de la más nueva a la más vieja para que el tope corte
  // las antiguas (índice zoneId ASC, timestamp DESC).
  const snap = await getDocs(
    query(
      collection(db, 'greenhouses', greenhouseId, 'readings'),
      where('zoneId', '==', zoneId),
      where(field, '>=', fromTs),
      where(field, '<=', toTs),
      orderBy(field, 'desc'),
      limit(MAX_MINUTE_DOCS),
    ),
  );
  const points = snap.docs
    .map((d) => parseReadingDoc(d.data()))
    .filter((p): p is HistoryPoint => p !== null);
  return sortPoints(points);
}

/** Serie para la gráfica: misma fuente y rango, reducida a MAX_CHART_POINTS. */
export async function fetchHistory(
  greenhouseId: string,
  zoneId: string,
  selection: HistorySelection,
  now: Date = new Date(),
): Promise<HistoryPoint[]> {
  return downsample(await fetchHistoryPoints(greenhouseId, zoneId, selection, now));
}

/** Mensaje claro para los errores que se pueden esperar. */
export function historyErrorMessage(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  if (err instanceof Error && /120 días|fecha de inicio|fecha de fin|fechas válidas/.test(err.message)) {
    return err.message;
  }
  if (code === 'failed-precondition') {
    return 'Falta publicar los índices de Firestore (firebase deploy --only firestore:indexes).';
  }
  if (code === 'permission-denied') {
    return 'No tienes permiso para ver el histórico de este invernadero.';
  }
  if (code === 'unavailable') {
    return 'Sin conexión: no se pudo cargar el histórico. Intenta de nuevo cuando vuelva el internet.';
  }
  return 'No se pudo cargar el histórico. Intenta de nuevo.';
}
