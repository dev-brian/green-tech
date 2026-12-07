import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useZones } from '../hooks/useZones';
import { useTelemetrySource } from '../hooks/useTelemetrySource';
import { useThresholdsByCrop } from '../hooks/useThresholds';
import { useHistory } from '../hooks/useHistory';
import ExportCsvButton from '../components/ExportCsvButton';
import ExportPdfButton from '../components/ExportPdfButton';
import { mergeZoneIds, zoneLabel } from '../lib/zones';
import type { HistoryExportMeta } from '../lib/csvExport';
import {
  customRangeError,
  granularityText,
  HISTORY_RANGES,
  HISTORY_VARIABLES,
  MAX_HISTORY_DAYS,
  resolveHistoryRange,
  seriesValues,
  yDomain,
  type HistoryGranularity,
  type HistoryPoint,
  type HistoryRange,
  type HistorySelection,
} from '../lib/history';
import { VARIABLES, GROUP_LABEL, formatValue, idealText, type VariableGroup } from '../lib/plainLanguage';
import type { HydroponicVariable, ThresholdRange } from '../lib/sensorThresholds';

const GROUPS: VariableGroup[] = ['aire', 'agua'];

const hourFormat = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric' });
const longDayFormat = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' });
const dateFormat = new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
const fullFormat = new Intl.DateTimeFormat('es-MX', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** Página de histórico por zona: 24 h, 7 días, 30 días, ciclo o rango elegido (#157). */
export default function HistoryPage() {
  const { activeWorkspace } = useAuth();
  const greenhouseId = activeWorkspace?.id ?? null;

  // Zonas registradas y las que ya mandan datos aunque nadie las haya registrado.
  const { zonesById } = useZones(greenhouseId);
  const { zonesById: liveZones } = useTelemetrySource(greenhouseId);
  const zoneIds = useMemo(
    () => mergeZoneIds(Object.keys(zonesById), Object.keys(liveZones)),
    [zonesById, liveZones],
  );

  // ?zona=zona-2 llega desde el tablero para abrir la zona que se estaba viendo.
  const [searchParams] = useSearchParams();
  const [pickedZone, setPickedZone] = useState<string | null>(() => searchParams.get('zona'));
  const zoneId = pickedZone && zoneIds.includes(pickedZone) ? pickedZone : (zoneIds[0] ?? null);

  const [selection, setSelection] = useState<HistorySelection>({ range: '24h' });
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);

  const { points, loading, error, reload } = useHistory(greenhouseId, zoneId, selection);

  // Umbrales del cultivo de la zona elegida (jitomate o lechuga).
  const { forCrop } = useThresholdsByCrop(greenhouseId);
  const thresholds = forCrop(zoneId ? (zonesById[zoneId]?.crop ?? liveZones[zoneId]?.crop) : null);

  // Resolución del rango: fechas, colección y si se exporta por minuto o por hora.
  const resolved = useMemo(() => {
    try {
      return resolveHistoryRange(selection);
    } catch {
      return null;
    }
  }, [selection]);

  const today = useMemo(() => new Date(), []);
  const minDate = new Date(today.getTime() - MAX_HISTORY_DAYS * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const maxDate = today.toISOString().slice(0, 10);

  const rangeLabel =
    selection.range === 'custom' && resolved
      ? `Personalizado (${dateFormat.format(resolved.from)} – ${dateFormat.format(resolved.to)})`
      : HISTORY_RANGES.find((r) => r.value === selection.range)?.label ?? 'Últimas 24 horas';

  const exportMeta: HistoryExportMeta | null = resolved
    ? {
        zoneLabel: zoneId ? zoneLabel(zoneId, zonesById, liveZones[zoneId]?.crop) : 'zona',
        range: selection.range,
        rangeLabel,
        from: resolved.from,
        to: resolved.to,
        granularity: resolved.granularity,
      }
    : null;

  function chooseRange(range: HistoryRange) {
    setCustomError(null);
    setSelection({ range });
  }

  function applyCustom() {
    if (!customFrom || !customTo) {
      setCustomError('Elige la fecha de inicio y la de fin.');
      return;
    }
    const from = new Date(`${customFrom}T00:00:00`);
    const endOfDay = new Date(`${customTo}T23:59:59.999`);
    const to = new Date(Math.min(endOfDay.getTime(), Date.now()));
    const problem = customRangeError(from, to, new Date());
    if (problem) {
      setCustomError(problem);
      return;
    }
    setCustomError(null);
    setSelection({ range: 'custom', from, to });
  }

  const dateText = resolved
    ? `${dateFormat.format(resolved.from)} – ${dateFormat.format(resolved.to)}`
    : '';

  return (
    <div
      className="container animate-fade-in"
      style={{ paddingTop: 'var(--space-md)', paddingBottom: 'var(--space-2xl)', display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}
    >
      <header style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
        <h1 className="display">Histórico</h1>
        <p style={{ maxWidth: 560 }}>
          Cómo han cambiado las lecturas de una zona. La franja verde marca el rango ideal.
          Elige el periodo y, si eres administrador, descárgalo en CSV o PDF.
        </p>
      </header>

      <section
        className="glass"
        aria-label="Filtros del histórico"
        style={{ padding: 'var(--space-sm) var(--space-md)', display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 'var(--space-sm)' }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 220px', minWidth: 0 }}>
          <span className="metric-label">Zona</span>
          <select
            value={zoneId ?? ''}
            onChange={(e) => setPickedZone(e.target.value)}
            disabled={zoneIds.length === 0}
            style={{ minHeight: 48, borderRadius: 12, padding: '0 12px', font: 'inherit', color: 'var(--text-primary)', background: 'var(--surface-strong)', border: '1px solid var(--line)' }}
          >
            {zoneIds.length === 0 && <option value="">Sin zonas todavía</option>}
            {zoneIds.map((id) => (
              <option key={id} value={id}>
                {zoneLabel(id, zonesById, liveZones[id]?.crop)}
              </option>
            ))}
          </select>
        </label>

        <div role="group" aria-label="Periodo" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-xs)' }}>
          {HISTORY_RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              className={selection.range === r.value ? 'btn-nm-primary' : 'btn-nm-secondary'}
              aria-pressed={selection.range === r.value}
              onClick={() => chooseRange(r.value)}
              style={{ minHeight: 48 }}
            >
              {r.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn-nm-secondary"
          onClick={reload}
          disabled={loading || !zoneId}
          aria-label="Actualizar histórico"
          style={{ minHeight: 48, display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" className={loading ? 'animate-spin' : undefined} />
          Actualizar
        </button>

        <fieldset
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 'var(--space-xs)', border: '1px solid var(--line)', borderRadius: 12, padding: '8px 12px', margin: 0 }}
        >
          <legend className="metric-label">Personalizado (hasta 120 días)</legend>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="metric-label">Desde</span>
            <input
              type="date"
              value={customFrom}
              min={minDate}
              max={maxDate}
              onChange={(e) => setCustomFrom(e.target.value)}
              style={{ minHeight: 48, color: 'var(--text-primary)', background: 'var(--surface-strong)', border: '1px solid var(--line)', borderRadius: 12, padding: '0 8px', font: 'inherit' }}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="metric-label">Hasta</span>
            <input
              type="date"
              value={customTo}
              min={customFrom || minDate}
              max={maxDate}
              onChange={(e) => setCustomTo(e.target.value)}
              style={{ minHeight: 48, color: 'var(--text-primary)', background: 'var(--surface-strong)', border: '1px solid var(--line)', borderRadius: 12, padding: '0 8px', font: 'inherit' }}
            />
          </label>
          <button type="button" className="btn-nm-secondary" onClick={applyCustom} style={{ minHeight: 48 }}>
            Aplicar
          </button>
        </fieldset>

        {exportMeta && !error && points.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-xs)' }}>
            <ExportCsvButton
              greenhouseId={greenhouseId}
              zoneId={zoneId}
              selection={selection}
              meta={exportMeta}
              hasData={points.length > 0}
            />
            <ExportPdfButton
              greenhouseId={greenhouseId}
              zoneId={zoneId}
              selection={selection}
              meta={exportMeta}
              hasData={points.length > 0}
              chartContainerId="historico-charts"
            />
          </div>
        )}
      </section>

      <p className="metric-label" role="status">
        {loading
          ? 'Cargando histórico…'
          : customError
            ? customError
            : resolved
              ? `${rangeLabel} · ${granularityText(resolved.granularity)} · ${points.length} puntos · ${dateText}`
              : ''}
      </p>

      {error ? (
        <div className="glass" role="alert" style={{ padding: 'var(--space-md)' }}>
          <p style={{ fontWeight: 600 }}>{error}</p>
        </div>
      ) : !zoneId ? (
        <EmptyMessage text="Todavía no hay zonas con lecturas en este invernadero." />
      ) : !loading && points.length === 0 && !customError ? (
        <EmptyMessage
          text={
            resolved?.granularity === 'hourly'
              ? `No hay promedios por hora de esta zona en ${rangeLabel.toLowerCase()}.`
              : `No hay lecturas de esta zona en ${rangeLabel.toLowerCase()}.`
          }
        />
      ) : (
        <div id="historico-charts" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
          {GROUPS.map((group) => (
            <section key={group} aria-labelledby={`historico-${group}`} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
              <h2 id={`historico-${group}`} style={{ fontSize: '1.125rem' }}>{GROUP_LABEL[group]}</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 'var(--space-sm)' }}>
                {HISTORY_VARIABLES.filter((v) => VARIABLES[v].group === group).map((v) => (
                  <VariableChart
                    key={v}
                    variable={v}
                    points={points}
                    range={selection.range}
                    granularity={resolved?.granularity ?? 'minute'}
                    threshold={thresholds[v]}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyMessage({ text }: { text: string }) {
  return (
    <div className="glass" style={{ padding: 'var(--space-lg)', textAlign: 'center' }}>
      <p>{text}</p>
    </div>
  );
}

function VariableChart({
  variable,
  points,
  range,
  granularity,
  threshold,
}: {
  variable: HydroponicVariable;
  points: HistoryPoint[];
  range: HistoryRange;
  granularity: HistoryGranularity;
  threshold: ThresholdRange;
}) {
  const info = VARIABLES[variable];
  const unit = info.unit ? ` ${info.unit}` : '';
  const values = seriesValues(points, variable);
  // El tanque no tiene máximo útil (100 %): solo se marca el mínimo.
  const hasMax = !(variable === 'tankLevel' && threshold.yellowMax >= 100);
  const ideal = { min: threshold.yellowMin, max: threshold.yellowMax };
  const domain = yDomain(values, ideal);

  const avg = values.length > 0 ? values.reduce((s, x) => s + x, 0) / values.length : null;
  const min = values.length > 0 ? Math.min(...values) : null;
  const max = values.length > 0 ? Math.max(...values) : null;
  const summary =
    avg === null || min === null || max === null
      ? 'Sin datos de esta variable en el periodo.'
      : `Promedio ${formatValue(variable, avg)}${unit} · mín. ${formatValue(variable, min)} · máx. ${formatValue(variable, max)}`;
  const tickFormat = granularity === 'hourly' ? longDayFormat : range === '7d' || range === 'custom' ? dayFormat : hourFormat;

  return (
    <article className="glass" style={{ padding: 'var(--space-sm) var(--space-md)', display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
      <h3 style={{ fontSize: '1rem' }}>
        {info.name}
        {info.technical && info.technical !== info.name ? ` (${info.technical})` : ''}
        {info.unit ? <span style={{ fontWeight: 500, color: 'var(--text-secondary)' }}> · {info.unit}</span> : null}
      </h3>
      <span className="metric-label">{idealText(variable, threshold)}</span>
      <div className="well" role="img" aria-label={`${info.name}: ${summary}`} style={{ padding: 8, height: 200 }}>
        {values.length === 0 ? (
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            Sin datos
          </div>
        ) : (
          <ResponsiveContainer>
            <LineChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <ReferenceArea
                y1={ideal.min}
                y2={hasMax ? ideal.max : domain[1]}
                fill="var(--status-ok-soft)"
                fillOpacity={0.6}
                ifOverflow="hidden"
              />
              <ReferenceLine y={ideal.min} stroke="var(--leaf)" strokeDasharray="4 4" ifOverflow="hidden" />
              {hasMax && <ReferenceLine y={ideal.max} stroke="var(--leaf)" strokeDasharray="4 4" ifOverflow="hidden" />}
              <XAxis
                dataKey="t"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                tickFormatter={(t: number) => tickFormat.format(new Date(t))}
                stroke="var(--text-secondary)"
                tick={{ fontSize: 12, fill: 'var(--text-secondary)' }}
                minTickGap={24}
              />
              <YAxis
                domain={domain}
                width={48}
                tickFormatter={(v: number) => v.toLocaleString('es-MX', { maximumFractionDigits: info.decimals })}
                stroke="var(--text-secondary)"
                tick={{ fontSize: 12, fill: 'var(--text-secondary)' }}
              />
              <Tooltip
                contentStyle={{
                  background: 'var(--surface-strong)',
                  border: '1px solid var(--line)',
                  borderRadius: 12,
                  boxShadow: 'var(--shadow-card)',
                }}
                itemStyle={{ color: 'var(--text-primary)', fontSize: '0.8125rem' }}
                labelStyle={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}
                labelFormatter={(label) => fullFormat.format(new Date(Number(label)))}
                formatter={(value) => [
                  typeof value === 'number' ? `${formatValue(variable, value)}${unit}` : String(value),
                  granularityText(granularity),
                ]}
              />
              <Line
                type="monotone"
                dataKey={variable}
                name={info.name}
                stroke="var(--status-blue)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
      <span className="metric-label">{summary}</span>
    </article>
  );
}
