import { Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { downloadHistoryCsv, type HistoryExportMeta } from '../lib/csvExport';
import type { HistoryPoint } from '../lib/history';

/**
 * Exportar CSV del rango visible en el histórico (T7.3 #77, #157).
 *
 * - Un operador **no ve** el botón (la exportación es solo para administradores).
 * - Se deshabilita cuando no hay puntos en el rango elegido.
 */
export default function ExportCsvButton({
  points,
  meta,
}: {
  points: ReadonlyArray<HistoryPoint>;
  meta: HistoryExportMeta;
}) {
  const { isAdmin } = useAuth();

  if (!isAdmin) return null;

  const disabled = points.length === 0;

  return (
    <button
      type="button"
      className="btn-nm-secondary"
      onClick={() => downloadHistoryCsv(points, meta)}
      disabled={disabled}
      aria-label={`Exportar histórico de ${meta.zoneLabel} en CSV`}
      style={{
        minHeight: 48,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'var(--space-xs)',
      }}
    >
      <Download size={16} strokeWidth={1.5} aria-hidden="true" />
      Exportar CSV
    </button>
  );
}
