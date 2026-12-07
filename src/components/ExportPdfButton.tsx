import { useRef, useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHistoryExportPoints } from '../hooks/useHistoryExportPoints';
import { exportHistoryPdf } from '../lib/pdfExport';
import type { HistoryExportMeta } from '../lib/csvExport';
import type { HistorySelection } from '../lib/history';

/**
 * Exportar PDF del rango visible en el histórico (T7.4 #78, #157).
 *
 * - Un operador **no ve** el botón (mismo criterio que el CSV).
 * - Al hacer clic pide la serie completa del rango con `fetchHistoryPoints`
 *   y captura las gráficas del contenedor indicado.
 */
export default function ExportPdfButton({
  greenhouseId,
  zoneId,
  selection,
  meta,
  hasData,
  chartContainerId,
}: {
  greenhouseId: string | null;
  zoneId: string | null;
  selection: HistorySelection;
  meta: HistoryExportMeta;
  hasData: boolean;
  /** id del elemento DOM que contiene las gráficas a capturar. */
  chartContainerId: string;
}) {
  const { isAdmin } = useAuth();
  const { load, loading, error } = useHistoryExportPoints(greenhouseId, zoneId, selection);
  const [exporting, setExporting] = useState(false);
  const busyRef = useRef(false);

  if (!isAdmin) return null;

  const disabled = !hasData || !greenhouseId || !zoneId || loading || exporting;

  async function handleExport() {
    if (busyRef.current) return;
    const container = document.getElementById(chartContainerId);
    if (!container) return;

    busyRef.current = true;
    setExporting(true);
    try {
      const points = await load();
      if (points.length > 0) await exportHistoryPdf({ container, points, meta });
    } catch (err) {
      console.error('Error al exportar el PDF:', err);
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
        aria-label={`Exportar reporte PDF de ${meta.zoneLabel}`}
        style={{
          minHeight: 48,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 'var(--space-xs)',
        }}
      >
        {loading || exporting ? (
          <Loader2 size={16} strokeWidth={1.5} style={{ animation: 'spin 0.7s linear infinite' }} aria-hidden="true" />
        ) : (
          <FileText size={16} strokeWidth={1.5} aria-hidden="true" />
        )}
        {loading ? 'Cargando…' : exporting ? 'Generando…' : 'Exportar PDF'}
      </button>
      {error && (
        <span className="metric-label" role="alert" style={{ fontSize: '0.8125rem' }}>
          {error}
        </span>
      )}
    </div>
  );
}
