import { useRef, useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { exportHistoryPdf } from '../lib/pdfExport';
import type { HistoryExportMeta } from '../lib/csvExport';
import type { HistoryPoint } from '../lib/history';

/**
 * Exportar PDF del rango visible en el histórico (T7.4 #78, #157).
 *
 * - Un operador **no ve** el botón (mismo criterio que el CSV).
 * - Captura las gráficas del contenedor indicado y genera un PDF con el
 *   encabezado del rango y el resumen estadístico de los puntos exportados.
 * - Mientras genera, muestra un indicador y bloquea el doble click.
 */
export default function ExportPdfButton({
  points,
  meta,
  chartContainerId,
}: {
  points: ReadonlyArray<HistoryPoint>;
  meta: HistoryExportMeta;
  /** id del elemento DOM que contiene las gráficas a capturar. */
  chartContainerId: string;
}) {
  const { isAdmin } = useAuth();
  const [exporting, setExporting] = useState(false);
  const busyRef = useRef(false);

  if (!isAdmin) return null;

  const disabled = exporting || points.length === 0;

  async function handleExport() {
    if (busyRef.current) return;
    const container = document.getElementById(chartContainerId);
    if (!container || points.length === 0) return;

    busyRef.current = true;
    setExporting(true);
    try {
      await exportHistoryPdf({ container, points, meta });
    } catch (err) {
      console.error('Error al exportar el PDF:', err);
    } finally {
      busyRef.current = false;
      setExporting(false);
    }
  }

  return (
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
      {exporting ? (
        <Loader2 size={16} strokeWidth={1.5} style={{ animation: 'spin 0.7s linear infinite' }} aria-hidden="true" />
      ) : (
        <FileText size={16} strokeWidth={1.5} aria-hidden="true" />
      )}
      {exporting ? 'Generando…' : 'Exportar PDF'}
    </button>
  );
}
