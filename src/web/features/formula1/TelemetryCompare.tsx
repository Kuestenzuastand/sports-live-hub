import { useEffect, useMemo, useState } from "react";
import type {
  F1Driver,
  F1TelemetryComparePayload,
  F1TelemetryPoint,
  MiniSectorColor,
} from "../../../shared/formula1";
import { IconActivity } from "../../components/Icons";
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

function buildZoomedPolyline(
  pts: Array<{ x: number; y: number }>,
  width: number,
  height: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): string {
  if (pts.length === 0) return "";
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const visible = pts.filter((p) => p.x >= minX - spanX * 0.05 && p.x <= maxX + spanX * 0.05);
  return visible
    .map((p) => {
      const px = ((p.x - minX) / spanX) * width;
      const py = height - ((p.y - minY) / spanY) * height;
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
  zoomRange,
}: {
  label: string;
  color: string;
  s1: MiniSectorColor[];
  s2: MiniSectorColor[];
  s3: MiniSectorColor[];
  zoomRange: [number, number];
}) {
  const all = [...s1, ...s2, ...s3];
  const isZoomed = zoomRange[0] > 0.2 || zoomRange[1] < 99.8;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
      <span className="num" style={{ width: "54px", fontWeight: 700, fontSize: "0.78rem", color }}>
        {label}
      </span>
      <div style={{ position: "relative", display: "flex", flex: 1, gap: "2px", height: "13px" }}>
        {all.map((c, i) => (
          <div key={i} className={`ms-${c}`} style={{ flex: 1, borderRadius: "2px" }} />
        ))}
        {all.length === 0 && (
          <span className="muted-text" style={{ fontSize: "0.75rem" }}>
            Keine Minisektoren
          </span>
        )}
        {/* Zeigt den aktuell gezoomten Ausschnitt auf der Gesamt-Rundenleiste */}
        {isZoomed && all.length > 0 && (
          <div
            style={{
              position: "absolute",
              left: `${zoomRange[0]}%`,
              width: `${Math.max(1, zoomRange[1] - zoomRange[0])}%`,
              top: "-2px",
              bottom: "-2px",
              border: "2px solid #f8fafc",
              borderRadius: "3px",
              background: "rgba(56, 189, 248, 0.22)",
              pointerEvents: "none",
            }}
          />
        )}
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

  // Hover & Interaktiver Brush-to-Zoom State (in 0..100% der Gesamtrunde)
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const [zoomRange, setZoomRange] = useState<[number, number]>([0, 100]);
  const [dragStartPct, setDragStartPct] = useState<number | null>(null);
  const [dragCurrentPct, setDragCurrentPct] = useState<number | null>(null);

  useEffect(() => {
    const safeLap = Math.max(2, Math.min(totalLaps, defaultLap));
    setLapA(safeLap);
    setLapB(safeLap);
    setZoomRange([0, 100]);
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

  // Globales mouseup, damit Drag-Zoom auch sauber abschließt, wenn die Maus das SVG verlässt
  useEffect(() => {
    if (dragStartPct === null) return;
    const onWinUp = () => {
      if (dragStartPct !== null && dragCurrentPct !== null) {
        const lo = Math.min(dragStartPct, dragCurrentPct);
        const hi = Math.max(dragStartPct, dragCurrentPct);
        const visibleSpan = zoomRange[1] - zoomRange[0];
        if (hi - lo >= Math.max(1.2, visibleSpan * 0.025)) {
          setZoomRange([Number(lo.toFixed(2)), Number(hi.toFixed(2))]);
        }
      }
      setDragStartPct(null);
      setDragCurrentPct(null);
    };
    window.addEventListener("mouseup", onWinUp);
    return () => window.removeEventListener("mouseup", onWinUp);
  }, [dragStartPct, dragCurrentPct, zoomRange]);

  const [zMin, zMax] = zoomRange;
  const zSpan = Math.max(0.5, zMax - zMin);
  const isZoomed = zMin > 0.2 || zMax < 99.8;

  const pctToSvgX = (pct: number, width: number) => ((pct - zMin) / zSpan) * width;

  const eventToLapPct = (e: React.MouseEvent<SVGSVGElement>): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return zMin + frac * zSpan;
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    const pct = eventToLapPct(e);
    setDragStartPct(pct);
    setDragCurrentPct(pct);
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const pct = eventToLapPct(e);
    setHoverPct(pct);
    if (dragStartPct !== null) {
      setDragCurrentPct(pct);
    }
  };

  const zoomOutStep = () => {
    const pad = zSpan * 0.4;
    const nextLo = Math.max(0, zMin - pad);
    const nextHi = Math.min(100, zMax + pad);
    setZoomRange([Number(nextLo.toFixed(1)), Number(nextHi.toFixed(1))]);
  };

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

  // Dynamische Y-Skalierung & Kurven-Zeitdelta innerhalb des gezoomten Bereichs!
  const zoomStats = useMemo(() => {
    if (!data) {
      return {
        minSpeed: 0,
        maxSpeed: 340,
        minDelta: -1,
        maxDelta: 1,
        distStartM: 0,
        distEndM: 0,
        sectionDeltaSec: null as number | null,
      };
    }
    const visA = data.pointsA.filter((p) => p.distPct >= zMin && p.distPct <= zMax);
    const visB = data.pointsB.filter((p) => p.distPct >= zMin && p.distPct <= zMax);
    const allSpd = [...visA, ...visB].map((p) => p.speed);
    const minSpeed = isZoomed && allSpd.length ? Math.max(0, Math.floor((Math.min(...allSpd) - 15) / 10) * 10) : 0;
    const maxSpeed = allSpd.length
      ? Math.max(minSpeed + 40, Math.ceil((Math.max(...allSpd) + 15) / 10) * 10)
      : 340;

    const visDelta = data.deltaSeries.filter((d) => d.distPct >= zMin && d.distPct <= zMax);
    const dVals = visDelta.map((d) => d.deltaSec);
    const maxAbs = dVals.length ? Math.max(...dVals.map((v) => Math.abs(v)), 0.25) : 1;
    const minDelta = isZoomed && dVals.length ? Math.min(...dVals) - 0.12 : -Math.min(8, maxAbs * 1.15);
    const maxDelta = isZoomed && dVals.length ? Math.max(...dVals) + 0.12 : Math.min(8, maxAbs * 1.15);

    const pStart = sampleAtPct(data.pointsA, zMin);
    const pEnd = sampleAtPct(data.pointsA, zMax);
    const sectionDeltaSec =
      visDelta.length >= 2
        ? Number((visDelta[visDelta.length - 1].deltaSec - visDelta[0].deltaSec).toFixed(3))
        : null;

    return {
      minSpeed,
      maxSpeed,
      minDelta: Number(minDelta.toFixed(2)),
      maxDelta: Number(maxDelta.toFixed(2)),
      distStartM: Math.round(pStart?.distM ?? 0),
      distEndM: Math.round(pEnd?.distM ?? 0),
      sectionDeltaSec,
    };
  }, [data, zMin, zMax, isZoomed]);

  const W = 900;

  // Aktives Brush-Rechteck beim Ziehen
  const brushOverlay = (height: number) => {
    if (dragStartPct === null || dragCurrentPct === null) return null;
    const lo = Math.min(dragStartPct, dragCurrentPct);
    const hi = Math.max(dragStartPct, dragCurrentPct);
    const x = pctToSvgX(lo, W);
    const w = Math.max(2, pctToSvgX(hi, W) - x);
    return (
      <rect
        x={x}
        y="0"
        width={w}
        height={height}
        fill="rgba(56, 189, 248, 0.24)"
        stroke="#38bdf8"
        strokeWidth="1.4"
      />
    );
  };

  const hoverLine = (height: number) =>
    hoverPct !== null && hoverPct >= zMin && hoverPct <= zMax ? (
      <line
        x1={pctToSvgX(hoverPct, W)}
        y1="0"
        x2={pctToSvgX(hoverPct, W)}
        y2={height}
        stroke="#f8fafc"
        strokeOpacity="0.65"
        strokeWidth="1.2"
      />
    ) : null;

  return (
    <div className="panel" style={{ userSelect: dragStartPct !== null ? "none" : "auto" }}>
      <div className="panel-header">
        <div>
          <h3 className="panel-title">
            <IconActivity size={15} /> Runden-Telemetrie &amp; Brush-to-Zoom
          </h3>
          <div className="muted-text" style={{ fontSize: "0.73rem", marginTop: "0.14rem" }}>
            Bereich in einem Chart ziehen zum Zoomen · Doppelklick = Reset
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", alignItems: "center" }}>
          <span style={{ color: COLOR_A, fontWeight: 700, fontSize: "0.82rem" }}>Fahrer A:</span>
          <select value={driverA} onChange={(e) => onSelectDriverA(Number(e.target.value))}>
            {drivers.map((d) => (
              <option key={d.driverNumber} value={d.driverNumber}>
                {d.acronym} (#{d.driverNumber})
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={totalLaps}
            value={lapA}
            onChange={(e) => setLapA(Math.max(1, Math.min(totalLaps, Number(e.target.value) || 1)))}
            style={{ width: "64px" }}
            title="Runde Fahrer A"
          />

          <span style={{ color: COLOR_B, fontWeight: 700, fontSize: "0.82rem", marginLeft: "0.3rem" }}>
            Fahrer B:
          </span>
          <select value={driverB} onChange={(e) => onSelectDriverB(Number(e.target.value))}>
            {drivers.map((d) => (
              <option key={d.driverNumber} value={d.driverNumber}>
                {d.acronym} (#{d.driverNumber})
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={totalLaps}
            value={lapB}
            onChange={(e) => setLapB(Math.max(1, Math.min(totalLaps, Number(e.target.value) || 1)))}
            style={{ width: "64px" }}
            title="Runde Fahrer B"
          />

          <button
            className="btn"
            onClick={() => loadTelemetry(driverA, driverB, lapA, lapB)}
            disabled={loading}
          >
            {loading ? "Lädt…" : "↻"}
          </button>
        </div>
      </div>

      {/* Zoom-Steuerleiste */}
      {data && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.5rem",
            padding: "0.5rem 0.75rem",
            background: "var(--bg-elev)",
            border: `1px solid ${isZoomed ? "rgba(56,189,248,0.55)" : "var(--border)"}`,
            borderRadius: "10px",
            marginBottom: "0.85rem",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
            <span className={`pill ${isZoomed ? "blue" : "muted"} num`}>
              🔍 {zoomStats.distStartM} m – {zoomStats.distEndM} m ({zMin.toFixed(0)}%–{zMax.toFixed(0)}%)
            </span>
            {isZoomed && zoomStats.sectionDeltaSec !== null && (
              <span
                className={`pill ${zoomStats.sectionDeltaSec >= 0 ? "blue" : "yellow"} num`}
                title="Zeitgewinn/-verlust genau innerhalb des markierten Streckenabschnitts"
              >
                Abschnitt-Δt: {zoomStats.sectionDeltaSec >= 0 ? "+" : ""}
                {zoomStats.sectionDeltaSec.toFixed(3)}s (
                {zoomStats.sectionDeltaSec >= 0 ? data.driverA.acronym : data.driverB.acronym} schneller)
              </span>
            )}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
            <button
              className="btn"
              style={{ fontSize: "0.74rem", padding: "0.24rem 0.55rem" }}
              onClick={() => setZoomRange([0, 34])}
            >
              Sektor 1
            </button>
            <button
              className="btn"
              style={{ fontSize: "0.74rem", padding: "0.24rem 0.55rem" }}
              onClick={() => setZoomRange([33, 68])}
            >
              Sektor 2
            </button>
            <button
              className="btn"
              style={{ fontSize: "0.74rem", padding: "0.24rem 0.55rem" }}
              onClick={() => setZoomRange([66, 100])}
            >
              Sektor 3
            </button>
            {isZoomed && (
              <>
                <button
                  className="btn"
                  style={{ fontSize: "0.74rem", padding: "0.24rem 0.55rem" }}
                  onClick={zoomOutStep}
                >
                  − Rauszoomen
                </button>
                <button
                  className="btn primary"
                  style={{ fontSize: "0.74rem", padding: "0.24rem 0.6rem" }}
                  onClick={() => setZoomRange([0, 100])}
                >
                  ↺ Reset (100%)
                </button>
              </>
            )}
          </div>
        </div>
      )}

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
                  : "Ziehen zum Zoomen"}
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
                  Maus bewegen · Ziehen = Zoom
                </div>
              )}
            </div>
          </div>

          {/* Minisektoren-Direktvergleich mit Zoom-Rahmen */}
          <div
            className="kpi-box"
            style={{ marginBottom: "0.85rem", display: "flex", flexDirection: "column", gap: "0.4rem" }}
          >
            <div className="kpi-label">Minisektoren-Übersicht (weißer Rahmen = Zoom-Ausschnitt)</div>
            <MiniSectorStrip
              label={data.driverA.acronym}
              color={COLOR_A}
              s1={data.lapA.segmentsS1}
              s2={data.lapA.segmentsS2}
              s3={data.lapA.segmentsS3}
              zoomRange={zoomRange}
            />
            <MiniSectorStrip
              label={data.driverB.acronym}
              color={COLOR_B}
              s1={data.lapB.segmentsS1}
              s2={data.lapB.segmentsS2}
              s3={data.lapB.segmentsS3}
              zoomRange={zoomRange}
            />
          </div>

          {/* 4 Synchronisierte Telemetrie-Spuren mit Brush-to-Zoom */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            {/* 1. Zeitdelta */}
            <div className="kpi-box" style={{ padding: "0.55rem 0.7rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.74rem", marginBottom: "0.25rem" }}>
                <span className="kpi-label">
                  1 · Zeitdelta Δt (Oben = {data.driverA.acronym} schneller · Unten = {data.driverB.acronym} schneller)
                </span>
                <span className="num muted-text">
                  {zoomStats.minDelta}s bis {zoomStats.maxDelta}s
                </span>
              </div>
              <svg
                viewBox={`0 0 ${W} 95`}
                width="100%"
                style={{ display: "block", height: "95px", cursor: "crosshair" }}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoverPct(null)}
                onDoubleClick={() => setZoomRange([0, 100])}
              >
                {zoomStats.minDelta <= 0 && zoomStats.maxDelta >= 0 && (
                  <line
                    x1="0"
                    y1={
                      95 -
                      ((0 - zoomStats.minDelta) /
                        Math.max(0.01, zoomStats.maxDelta - zoomStats.minDelta)) *
                        95
                    }
                    x2={W}
                    y2={
                      95 -
                      ((0 - zoomStats.minDelta) /
                        Math.max(0.01, zoomStats.maxDelta - zoomStats.minDelta)) *
                        95
                    }
                    stroke="#334155"
                    strokeDasharray="4 4"
                  />
                )}
                <polyline
                  fill="none"
                  stroke="#a78bfa"
                  strokeWidth="2.2"
                  points={buildZoomedPolyline(
                    data.deltaSeries.map((d) => ({ x: d.distPct, y: d.deltaSec })),
                    W,
                    95,
                    zMin,
                    zMax,
                    zoomStats.minDelta,
                    zoomStats.maxDelta,
                  )}
                />
                {brushOverlay(95)}
                {hoverLine(95)}
              </svg>
            </div>

            {/* 2. Geschwindigkeit (km/h) */}
            <div className="kpi-box" style={{ padding: "0.55rem 0.7rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.74rem", marginBottom: "0.25rem" }}>
                <span className="kpi-label">2 · Geschwindigkeit (km/h)</span>
                <span className="num muted-text">
                  {zoomStats.minSpeed} – {zoomStats.maxSpeed} km/h
                </span>
              </div>
              <svg
                viewBox={`0 0 ${W} 155`}
                width="100%"
                style={{ display: "block", height: "155px", cursor: "crosshair" }}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoverPct(null)}
                onDoubleClick={() => setZoomRange([0, 100])}
              >
                {[0.25, 0.5, 0.75].map((f) => (
                  <line key={f} x1="0" y1={155 * f} x2={W} y2={155 * f} stroke="#1e293b" />
                ))}
                <polyline
                  fill="none"
                  stroke={COLOR_B}
                  strokeWidth="2"
                  opacity="0.9"
                  points={buildZoomedPolyline(
                    data.pointsB.map((p) => ({ x: p.distPct, y: p.speed })),
                    W,
                    155,
                    zMin,
                    zMax,
                    zoomStats.minSpeed,
                    zoomStats.maxSpeed,
                  )}
                />
                <polyline
                  fill="none"
                  stroke={COLOR_A}
                  strokeWidth="2.3"
                  points={buildZoomedPolyline(
                    data.pointsA.map((p) => ({ x: p.distPct, y: p.speed })),
                    W,
                    155,
                    zMin,
                    zMax,
                    zoomStats.minSpeed,
                    zoomStats.maxSpeed,
                  )}
                />
                {brushOverlay(155)}
                {hoverLine(155)}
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
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoverPct(null)}
                onDoubleClick={() => setZoomRange([0, 100])}
              >
                {data.pointsA
                  .filter((p) => p.brake > 0 && p.distPct >= zMin && p.distPct <= zMax)
                  .map((p, i) => (
                    <rect
                      key={`ba-${i}`}
                      x={pctToSvgX(p.distPct, W)}
                      y="0"
                      width={Math.max(4, (100 / zSpan) * 3.5)}
                      height="95"
                      fill="#ef4444"
                      opacity="0.2"
                    />
                  ))}
                <polyline
                  fill="none"
                  stroke={COLOR_B}
                  strokeWidth="1.8"
                  opacity="0.85"
                  points={buildZoomedPolyline(
                    data.pointsB.map((p) => ({ x: p.distPct, y: p.throttle })),
                    W,
                    95,
                    zMin,
                    zMax,
                    0,
                    105,
                  )}
                />
                <polyline
                  fill="none"
                  stroke={COLOR_A}
                  strokeWidth="2.1"
                  points={buildZoomedPolyline(
                    data.pointsA.map((p) => ({ x: p.distPct, y: p.throttle })),
                    W,
                    95,
                    zMin,
                    zMax,
                    0,
                    105,
                  )}
                />
                {brushOverlay(95)}
                {hoverLine(95)}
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
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoverPct(null)}
                onDoubleClick={() => setZoomRange([0, 100])}
              >
                {data.pointsA
                  .filter((p) => p.drs >= 10 && p.distPct >= zMin && p.distPct <= zMax)
                  .map((p, i) => (
                    <rect
                      key={`drs-${i}`}
                      x={pctToSvgX(p.distPct, W)}
                      y="0"
                      width={Math.max(5, (100 / zSpan) * 4)}
                      height="80"
                      fill="#22c55e"
                      opacity="0.18"
                    />
                  ))}
                <polyline
                  fill="none"
                  stroke={COLOR_B}
                  strokeWidth="1.8"
                  opacity="0.85"
                  points={buildZoomedPolyline(
                    data.pointsB.map((p) => ({ x: p.distPct, y: p.gear })),
                    W,
                    80,
                    zMin,
                    zMax,
                    0,
                    9,
                  )}
                />
                <polyline
                  fill="none"
                  stroke={COLOR_A}
                  strokeWidth="2.1"
                  points={buildZoomedPolyline(
                    data.pointsA.map((p) => ({ x: p.distPct, y: p.gear })),
                    W,
                    80,
                    zMin,
                    zMax,
                    0,
                    9,
                  )}
                />
                {brushOverlay(80)}
                {hoverLine(80)}
              </svg>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
