import { useEffect, useMemo, useState } from "react";
import type {
  F1Driver,
  F1TelemetryComparePayload,
  F1TelemetryPoint,
  MiniSectorColor,
} from "../../../shared/formula1";
import { getF1TelemetryCompare } from "../../lib/api";
import { formatLapTime } from "./TimingTower";

interface Props {
  sessionKey: number;
  drivers: F1Driver[];
  totalLaps: number;
  driverA: number;
  driverB: number;
  defaultLap: number;
  onSelectDriverA: (n: number) => void;
  onSelectDriverB: (n: number) => void;
}

const COLOR_A = "#38bdf8";
const COLOR_B = "#fb923c";

function sampleAtPct(pts: F1TelemetryPoint[], pct: number): F1TelemetryPoint | null {
  if (pts.length === 0) return null;
  let best = pts[0];
  let bestDiff = Math.abs(pts[0].distPct - pct);
  for (let i = 1; i < pts.length; i++) {
    const d = Math.abs(pts[i].distPct - pct);
    if (d < bestDiff) {
      bestDiff = d;
      best = pts[i];
    }
  }
  return best;
}

function buildPolyline(
  pts: Array<{ x: number; y: number }>,
  width: number,
  height: number,
  minY: number,
  maxY: number,
): string {
  if (pts.length === 0) return "";
  const span = Math.max(1e-6, maxY - minY);
  return pts
    .map((p) => {
      const px = (p.x / 100) * width;
      const py = height - ((p.y - minY) / span) * height;
      return `${px.toFixed(1)},${Math.max(2, Math.min(height - 2, py)).toFixed(1)}`;
    })
    .join(" ");
}

function MiniSectorStrip({
  label,
  color,
  s1,
  s2,
  s3,
}: {
  label: string;
  color: string;
  s1: MiniSectorColor[];
  s2: MiniSectorColor[];
  s3: MiniSectorColor[];
}) {
  const all = [...s1, ...s2, ...s3];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
      <span className="num" style={{ width: "54px", fontWeight: 700, fontSize: "0.78rem", color }}>
        {label}
      </span>
      <div style={{ display: "flex", flex: 1, gap: "2px", height: "12px" }}>
        {all.map((c, i) => (
          <div key={i} className={`ms-${c}`} style={{ flex: 1, borderRadius: "2px" }} />
        ))}
        {all.length === 0 && <span className="muted-text" style={{ fontSize: "0.75rem" }}>Keine Minisektoren</span>}
      </div>
    </div>
  );
}

export function TelemetryCompare({
  sessionKey,
  drivers,
  totalLaps,
  driverA,
  driverB,
  defaultLap,
  onSelectDriverA,
  onSelectDriverB,
}: Props) {
  const [lapA, setLapA] = useState<number>(Math.max(2, Math.min(totalLaps, defaultLap)));
  const [lapB, setLapB] = useState<number>(Math.max(2, Math.min(totalLaps, defaultLap)));
  const [data, setData] = useState<F1TelemetryComparePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [hoverPct, setHoverPct] = useState<number | null>(null);

  // Synchronisiere Standard-Runde, wenn Session wechselt
  useEffect(() => {
    const safeLap = Math.max(2, Math.min(totalLaps, defaultLap));
    setLapA(safeLap);
    setLapB(safeLap);
  }, [sessionKey, totalLaps]);

  const loadTelemetry = async (dA: number, dB: number, lA: number, lB: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getF1TelemetryCompare({
        sessionKey,
        driverA: dA,
        driverB: dB,
        lapA: lA,
        lapB: lB,
      });
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (sessionKey && driverA && driverB) {
      loadTelemetry(driverA, driverB, lapA, lapB);
    }
  }, [sessionKey, driverA, driverB, lapA, lapB]);

  const hoverReadout = useMemo(() => {
    if (!data || hoverPct === null) return null;
    const pA = sampleAtPct(data.pointsA, hoverPct);
    const pB = sampleAtPct(data.pointsB, hoverPct);
    const dPt =
      data.deltaSeries.length > 0
        ? data.deltaSeries[
            Math.max(
              0,
              Math.min(
                data.deltaSeries.length - 1,
                Math.round((hoverPct / 100) * (data.deltaSeries.length - 1)),
              ),
            )
          ]
        : null;
    return { pA, pB, dPt };
  }, [data, hoverPct]);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    setHoverPct(pct);
  };

  const W = 900;
  const maxDeltaAbs = useMemo(() => {
    if (!data || data.deltaSeries.length === 0) return 1;
    const m = Math.max(...data.deltaSeries.map((d) => Math.abs(d.deltaSec)), 0.35);
    return Math.min(8, Number((m * 1.15).toFixed(2)));
  }, [data]);

  const maxSpeed = useMemo(() => {
    if (!data) return 340;
    return Math.max(300, Math.ceil(Math.max(data.maxSpeedA, data.maxSpeedB) / 20) * 20);
  }, [data]);

  return (
    <div className="panel">
      <div className="panel-header">
        <h3 className="panel-title">📈 Runden-Telemetrie-Vergleich (über Distanz)</h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
          <span style={{ color: COLOR_A, fontWeight: 700, fontSize: "0.82rem" }}>Fahrer A:</span>
          <select value={driverA} onChange={(e) => onSelectDriverA(Number(e.target.value))}>
            {drivers.map((d) => (
              <option key={d.driverNumber} value={d.driverNumber}>
                {d.acronym} (#{d.driverNumber}) – {d.teamName}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={totalLaps}
            value={lapA}
            onChange={(e) => setLapA(Math.max(1, Math.min(totalLaps, Number(e.target.value) || 1)))}
            style={{ width: "68px" }}
            title="Runde Fahrer A"
          />

          <span style={{ color: COLOR_B, fontWeight: 700, fontSize: "0.82rem", marginLeft: "0.35rem" }}>
            Fahrer B:
          </span>
          <select value={driverB} onChange={(e) => onSelectDriverB(Number(e.target.value))}>
            {drivers.map((d) => (
              <option key={d.driverNumber} value={d.driverNumber}>
                {d.acronym} (#{d.driverNumber}) – {d.teamName}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={totalLaps}
            value={lapB}
            onChange={(e) => setLapB(Math.max(1, Math.min(totalLaps, Number(e.target.value) || 1)))}
            style={{ width: "68px" }}
            title="Runde Fahrer B"
          />

          <button
            className="btn"
            onClick={() => loadTelemetry(driverA, driverB, lapA, lapB)}
            disabled={loading}
          >
            {loading ? "Lädt…" : "↻ Neu laden"}
          </button>
        </div>
      </div>

      {error && <div className="err-banner">Telemetrie-Fehler: {error}</div>}

      {loading && !data ? (
        <div className="muted-text" style={{ padding: "1.5rem 0" }}>
          Lade hochauflösende Runden-Telemetrie (Speed, Gas, Bremse, Gang, RPM, DRS) von OpenF1…
        </div>
      ) : data ? (
        <>
          {/* KPI-Vergleichs-Header */}
          <div className="kpi-strip" style={{ marginBottom: "0.85rem" }}>
            <div className="kpi-box" style={{ borderColor: "rgba(56,189,248,0.45)" }}>
              <div className="kpi-label" style={{ color: COLOR_A }}>
                {data.driverA.acronym} · Runde {data.lapA.lapNumber}
              </div>
              <div className="kpi-val num">{formatLapTime(data.lapA.lapDuration)}</div>
              <div className="muted-text num" style={{ fontSize: "0.73rem" }}>
                Top {data.maxSpeedA} km/h · S1 {data.lapA.durationS1?.toFixed(2) ?? "—"} · S2{" "}
                {data.lapA.durationS2?.toFixed(2) ?? "—"} · S3 {data.lapA.durationS3?.toFixed(2) ?? "—"}
              </div>
            </div>

            <div className="kpi-box" style={{ borderColor: "rgba(251,146,60,0.45)" }}>
              <div className="kpi-label" style={{ color: COLOR_B }}>
                {data.driverB.acronym} · Runde {data.lapB.lapNumber}
              </div>
              <div className="kpi-val num">{formatLapTime(data.lapB.lapDuration)}</div>
              <div className="muted-text num" style={{ fontSize: "0.73rem" }}>
                Top {data.maxSpeedB} km/h · S1 {data.lapB.durationS1?.toFixed(2) ?? "—"} · S2{" "}
                {data.lapB.durationS2?.toFixed(2) ?? "—"} · S3 {data.lapB.durationS3?.toFixed(2) ?? "—"}
              </div>
            </div>

            <div className="kpi-box">
              <div className="kpi-label">Runden-Delta (B − A)</div>
              <div
                className="kpi-val num"
                style={{
                  color:
                    data.lapA.lapDuration && data.lapB.lapDuration
                      ? data.lapB.lapDuration - data.lapA.lapDuration >= 0
                        ? COLOR_A
                        : COLOR_B
                      : "var(--text)",
                }}
              >
                {data.lapA.lapDuration && data.lapB.lapDuration
                  ? `${data.lapB.lapDuration - data.lapA.lapDuration >= 0 ? "+" : ""}${(
                      data.lapB.lapDuration - data.lapA.lapDuration
                    ).toFixed(3)}s`
                  : "—"}
              </div>
              <div className="muted-text" style={{ fontSize: "0.73rem" }}>
                {data.lapA.lapDuration && data.lapB.lapDuration
                  ? data.lapB.lapDuration > data.lapA.lapDuration
                    ? `${data.driverA.acronym} schneller`
                    : `${data.driverB.acronym} schneller`
                  : "Hover über Charts für Live-Cursor"}
              </div>
            </div>

            <div className="kpi-box">
              <div className="kpi-label">Cursor-Messpunkt</div>
              {hoverReadout?.pA && hoverReadout?.pB ? (
                <div className="num" style={{ fontSize: "0.76rem", marginTop: "0.2rem", lineHeight: 1.4 }}>
                  <div>
                    <strong>{hoverReadout.dPt?.distM ?? 0} m</strong> · Δt{" "}
                    <strong
                      style={{
                        color: (hoverReadout.dPt?.deltaSec ?? 0) >= 0 ? COLOR_A : COLOR_B,
                      }}
                    >
                      {(hoverReadout.dPt?.deltaSec ?? 0) >= 0 ? "+" : ""}
                      {hoverReadout.dPt?.deltaSec.toFixed(3)}s
                    </strong>
                  </div>
                  <div style={{ color: COLOR_A }}>
                    {data.driverA.acronym}: {hoverReadout.pA.speed} km/h · G{hoverReadout.pA.gear} · Gas{" "}
                    {hoverReadout.pA.throttle}% {hoverReadout.pA.brake > 0 ? "· BRK" : ""}{" "}
                    {hoverReadout.pA.drs >= 10 ? "· DRS" : ""}
                  </div>
                  <div style={{ color: COLOR_B }}>
                    {data.driverB.acronym}: {hoverReadout.pB.speed} km/h · G{hoverReadout.pB.gear} · Gas{" "}
                    {hoverReadout.pB.throttle}% {hoverReadout.pB.brake > 0 ? "· BRK" : ""}{" "}
                    {hoverReadout.pB.drs >= 10 ? "· DRS" : ""}
                  </div>
                </div>
              ) : (
                <div className="muted-text" style={{ fontSize: "0.78rem", marginTop: "0.25rem" }}>
                  Maus über ein Diagramm bewegen
                </div>
              )}
            </div>
          </div>

          {/* Minisektoren-Direktvergleich */}
          <div
            className="kpi-box"
            style={{ marginBottom: "0.85rem", display: "flex", flexDirection: "column", gap: "0.4rem" }}
          >
            <div className="kpi-label">Minisektoren-Vergleich (S1 · S2 · S3)</div>
            <MiniSectorStrip
              label={data.driverA.acronym}
              color={COLOR_A}
              s1={data.lapA.segmentsS1}
              s2={data.lapA.segmentsS2}
              s3={data.lapA.segmentsS3}
            />
            <MiniSectorStrip
              label={data.driverB.acronym}
              color={COLOR_B}
              s1={data.lapB.segmentsS1}
              s2={data.lapB.segmentsS2}
              s3={data.lapB.segmentsS3}
            />
          </div>

          {/* 4 Synchronisierte Telemetrie-Spuren */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            {/* 1. Zeitdelta */}
            <div className="kpi-box" style={{ padding: "0.55rem 0.7rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.74rem", marginBottom: "0.25rem" }}>
                <span className="kpi-label">
                  1 · Zeitdelta Δt (Oben = {data.driverA.acronym} schneller · Unten = {data.driverB.acronym} schneller)
                </span>
                <span className="num muted-text">±{maxDeltaAbs}s</span>
              </div>
              <svg
                viewBox={`0 0 ${W} 95`}
                width="100%"
                style={{ display: "block", height: "95px", cursor: "crosshair" }}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoverPct(null)}
              >
                <line x1="0" y1="47.5" x2={W} y2="47.5" stroke="#334155" strokeDasharray="4 4" />
                <polyline
                  fill="none"
                  stroke="#a78bfa"
                  strokeWidth="2.2"
                  points={buildPolyline(
                    data.deltaSeries.map((d) => ({ x: d.distPct, y: d.deltaSec })),
                    W,
                    95,
                    -maxDeltaAbs,
                    maxDeltaAbs,
                  )}
                />
                {hoverPct !== null && (
                  <line
                    x1={(hoverPct / 100) * W}
                    y1="0"
                    x2={(hoverPct / 100) * W}
                    y2="95"
                    stroke="#f8fafc"
                    strokeOpacity="0.6"
                    strokeWidth="1.2"
                  />
                )}
              </svg>
            </div>

            {/* 2. Geschwindigkeit (km/h) */}
            <div className="kpi-box" style={{ padding: "0.55rem 0.7rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.74rem", marginBottom: "0.25rem" }}>
                <span className="kpi-label">2 · Geschwindigkeit (km/h)</span>
                <span className="num muted-text">0 – {maxSpeed} km/h</span>
              </div>
              <svg
                viewBox={`0 0 ${W} 150`}
                width="100%"
                style={{ display: "block", height: "150px", cursor: "crosshair" }}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoverPct(null)}
              >
                {[0.25, 0.5, 0.75].map((f) => (
                  <line key={f} x1="0" y1={150 * f} x2={W} y2={150 * f} stroke="#1e293b" />
                ))}
                <polyline
                  fill="none"
                  stroke={COLOR_B}
                  strokeWidth="2"
                  opacity="0.9"
                  points={buildPolyline(
                    data.pointsB.map((p) => ({ x: p.distPct, y: p.speed })),
                    W,
                    150,
                    0,
                    maxSpeed,
                  )}
                />
                <polyline
                  fill="none"
                  stroke={COLOR_A}
                  strokeWidth="2.2"
                  points={buildPolyline(
                    data.pointsA.map((p) => ({ x: p.distPct, y: p.speed })),
                    W,
                    150,
                    0,
                    maxSpeed,
                  )}
                />
                {hoverPct !== null && (
                  <line
                    x1={(hoverPct / 100) * W}
                    y1="0"
                    x2={(hoverPct / 100) * W}
                    y2="150"
                    stroke="#f8fafc"
                    strokeOpacity="0.6"
                    strokeWidth="1.2"
                  />
                )}
              </svg>
            </div>

            {/* 3. Gas (%) & Bremse */}
            <div className="kpi-box" style={{ padding: "0.55rem 0.7rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.74rem", marginBottom: "0.25rem" }}>
                <span className="kpi-label">3 · Gaspedal (%) &amp; Bremszonen (Rot)</span>
                <span className="num muted-text">0 – 100 %</span>
              </div>
              <svg
                viewBox={`0 0 ${W} 95`}
                width="100%"
                style={{ display: "block", height: "95px", cursor: "crosshair" }}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoverPct(null)}
              >
                {/* Brems-Balken im Hintergrund */}
                {data.pointsA.map((p, i) =>
                  p.brake > 0 ? (
                    <rect
                      key={`ba-${i}`}
                      x={(p.distPct / 100) * W}
                      y="0"
                      width="4"
                      height="95"
                      fill="#ef4444"
                      opacity="0.18"
                    />
                  ) : null,
                )}
                <polyline
                  fill="none"
                  stroke={COLOR_B}
                  strokeWidth="1.8"
                  opacity="0.85"
                  points={buildPolyline(
                    data.pointsB.map((p) => ({ x: p.distPct, y: p.throttle })),
                    W,
                    95,
                    0,
                    105,
                  )}
                />
                <polyline
                  fill="none"
                  stroke={COLOR_A}
                  strokeWidth="2"
                  points={buildPolyline(
                    data.pointsA.map((p) => ({ x: p.distPct, y: p.throttle })),
                    W,
                    95,
                    0,
                    105,
                  )}
                />
                {hoverPct !== null && (
                  <line
                    x1={(hoverPct / 100) * W}
                    y1="0"
                    x2={(hoverPct / 100) * W}
                    y2="95"
                    stroke="#f8fafc"
                    strokeOpacity="0.6"
                    strokeWidth="1.2"
                  />
                )}
              </svg>
            </div>

            {/* 4. Gang (1-8) & DRS */}
            <div className="kpi-box" style={{ padding: "0.55rem 0.7rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.74rem", marginBottom: "0.25rem" }}>
                <span className="kpi-label">4 · Gangwahl (1–8) &amp; DRS-Aktivierung (Grün)</span>
                <span className="num muted-text">Gänge 1 – 8</span>
              </div>
              <svg
                viewBox={`0 0 ${W} 80`}
                width="100%"
                style={{ display: "block", height: "80px", cursor: "crosshair" }}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoverPct(null)}
              >
                {data.pointsA.map((p, i) =>
                  p.drs >= 10 ? (
                    <rect
                      key={`drs-${i}`}
                      x={(p.distPct / 100) * W}
                      y="0"
                      width="5"
                      height="80"
                      fill="#22c55e"
                      opacity="0.16"
                    />
                  ) : null,
                )}
                <polyline
                  fill="none"
                  stroke={COLOR_B}
                  strokeWidth="1.8"
                  opacity="0.85"
                  points={buildPolyline(
                    data.pointsB.map((p) => ({ x: p.distPct, y: p.gear })),
                    W,
                    80,
                    0,
                    9,
                  )}
                />
                <polyline
                  fill="none"
                  stroke={COLOR_A}
                  strokeWidth="2"
                  points={buildPolyline(
                    data.pointsA.map((p) => ({ x: p.distPct, y: p.gear })),
                    W,
                    80,
                    0,
                    9,
                  )}
                />
                {hoverPct !== null && (
                  <line
                    x1={(hoverPct / 100) * W}
                    y1="0"
                    x2={(hoverPct / 100) * W}
                    y2="80"
                    stroke="#f8fafc"
                    strokeOpacity="0.6"
                    strokeWidth="1.2"
                  />
                )}
              </svg>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
