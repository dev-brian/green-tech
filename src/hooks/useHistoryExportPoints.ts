import { useCallback, useState } from 'react';
import { fetchHistoryPoints, historyErrorMessage } from '../lib/historyService';
import type { HistorySelection } from '../lib/history';

/**
 * Carga la serie completa del rango solo cuando se va a exportar (#157).
 *
 * La gráfica trabaja con `points` reducidos a 288 por `downsample`; el CSV y
 * el PDF deben incluir **todas** las lecturas del rango y por eso se piden de
 * nuevo con la misma selección. Así el archivo no dice "minuto" cuando en
 * realidad contiene promedios de grupos.
 */
export function useHistoryExportPoints(
  greenhouseId: string | null,
  zoneId: string | null,
  selection: HistorySelection,
) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!greenhouseId || !zoneId) return [];
    setLoading(true);
    setError(null);
    try {
      return await fetchHistoryPoints(greenhouseId, zoneId, selection);
    } catch (err) {
      console.error('Error al cargar los datos para exportar:', err);
      setError(historyErrorMessage(err));
      return [];
    } finally {
      setLoading(false);
    }
  }, [greenhouseId, zoneId, selection]);

  return { load, loading, error };
}
