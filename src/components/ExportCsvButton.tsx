import { useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHistoryExportPoints } from '../hooks/useHistoryExportPoints';
import { downloadHistoryCsv, type HistoryExportMeta } from '../lib/csvExport';
import type { HistorySelection } from '../lib/history';

/**
 * Exportar CSV del rango visible en el histórico (T7.3 #77, #157).
 *
 * - Un operador **no ve** el botón (la exportación es solo para administradores).
 * - Al hacer clic pide la serie completa del rango con `fetchHistoryPoints`,
 *   no la serie reducida que se dibuja en la gráfica.
 */
export default function ExportCsvButton({
  greenhouseId,
  zoneId,
  selection,
  meta,
  hasData,
}: {
  greenhouseId: string | null;
  zoneId: string | null;
  selection: HistorySelection;
  meta: HistoryExportMeta;
  hasData: boolean;
}) {
  const { isAdmin } = useAuth();
  const { load, loading, error } = useHistoryExportPoints(greenhouseId, zoneId, selection);
  const [exporting, setExporting] = useState(false);
  const busyRef = useRef(false);

  if (!isAdmin) return null;

  const disabled = !hasData || !greenhouseId || !zoneId || loading || exporting;

  async function handleExport() {
    if (busyRef.current) return;
    busyRef.current = true;
    setExporting(true);
    try {
      const points = await load();
      if (points.length > 0) downloadHistoryCsv(points, meta);
    } finally {
      busyRef.current = false;
      setExporting(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <button
        type="button"
        className="btn-nm-secondary"
        onClick={handleExport}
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
        {loading ? 'Cargando…' : 'Exportar CSV'}
      </button>
      {error && (
        <span className="metric-label" role="alert" style={{ fontSize: '0.8125rem' }}>
          {error}
        </span>
      )}
    </div>
  );
}
