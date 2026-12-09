import type { SkiJumpingLivePayload, WindSensorReading } from "../../../shared/ski-jumping";

interface Props {
  data: SkiJumpingLivePayload;
  isSimulating: boolean;
}

function sensorColor(dir: WindSensorReading["direction"]): string {
  if (dir === "headwind") return "#22c55e";
  if (dir === "tailwind") return "#ef4444";
  return "#94a3b8";
}

function formatWind(ms: number | null): string {
  if (ms === null) return "—";
  return `${ms > 0 ? "+" : ""}${ms.toFixed(2)} m/s`;
}

/**
 * Animierte SVG-Schanzen-Ansicht mit 5 Windmesser-Stationen entlang des Hangs,
 * Windkorridor-Anzeige, Startampel, Gate, grüner To-Beat-Laserlinie & Wind-Historie.
 */
export function HillWindVisualizer({ data, isSimulating }: Props) {
  const jumper = data.currentJumper;
  const hillSize = data.hillSize || 134;
  const kPoint = data.kPoint || Math.round(hillSize * 0.89);
  const toBeat = jumper?.toBeatMeters ?? kPoint + 6;
  const avgWind = data.windAverageMs ?? 0;

  // Koordinaten entlang der Schanzen-Kurve (SVG ViewBox 760 x 320)
  // Tisch bei (225, 118), Landehang bis (670, 272)
  const meterToSlopePoint = (meters: number) => {
    const minM = Math.max(60, kPoint - 45);
    const maxM = hillSize + 14;
    const t = Math.max(0.05, Math.min(0.98, (meters - minM) / (maxM - minM)));
    const x = 250 + t * 410;
    const y = 136 + Math.pow(t, 1.12) * 134;
    return { x, y };
  };

  const kPt = meterToSlopePoint(kPoint);
  const hsPt = meterToSlopePoint(hillSize);
  const tbPt = meterToSlopePoint(toBeat);

  // Windkorridor-Position (-2.5 bis +2.5 m/s)
  const clampWindPct = (v: number) => Math.max(2, Math.min(98, ((v + 2.5) / 5.0) * 100));
  const corridorLeft = clampWindPct(data.windCorridorMinMs);
  const corridorWidth = clampWindPct(data.windCorridorMaxMs) - corridorLeft;
  const needlePct = clampWindPct(avgWind);
  const inCorridor = avgWind >= data.windCorridorMinMs && avgWind <= data.windCorridorMaxMs;

  const isEstimatedSensors = data.windSensors.every((s) => s.isEstimated);

  return (
    <div className="panel" style={{ position: "relative", overflow: "hidden" }}>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">
            🏔️ Schanzen-Windmesser &amp; Telemetrie
            <span className="pill blue num">
              K{kPoint} / HS{hillSize}
            </span>
          </h2>
          <div className="muted-text" style={{ fontSize: "0.78rem", marginTop: "0.18rem" }}>
            {data.eventPlace} · {data.eventTitle} · {data.roundHeader}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
          {isSimulating ? (
            <span className="pill purple">
              <span className="pulse-dot" /> 5-Sektor-Simulation aktiv
            </span>
          ) : isEstimatedSensors ? (
            <span
              className="pill muted"
              title="FIS veröffentlicht im öffentlichen Feed den gemittelten Windwert; Einzelsensoren werden aktiv, sobald FIS sie im Live-Stream liefert."
            >
              FIS-Mittelwert-Modus
            </span>
          ) : (
            <span className="pill green">Einzelsensoren aktiv</span>
          )}
        </div>
      </div>

      {/* SVG-Schanzenprofil + 5 Windmesser-Stationen */}
      <div
        style={{
          background: "linear-gradient(180deg, #070d1b 0%, #0d172b 100%)",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          padding: "0.5rem",
        }}
      >
        <svg viewBox="0 0 760 320" width="100%" style={{ display: "block", height: "auto" }}>
          <defs>
            <linearGradient id="hillFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e3a5f" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#0b1222" stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="flightArc" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#22c55e" stopOpacity="0.9" />
            </linearGradient>
            <filter id="glowGreen" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Hintergrund-Grid */}
          {[70, 130, 190, 250].map((y) => (
            <line
              key={y}
              x1="15"
              y1={y}
              x2="745"
              y2={y}
              stroke="#1e293b"
              strokeDasharray="4 6"
              strokeWidth="1"
            />
          ))}

          {/* Anlaufturm + Gate */}
          <path
            d="M 46 36 L 170 112 L 228 118"
            fill="none"
            stroke="#64748b"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="68" y1="50" x2="68" y2="295" stroke="#1e293b" strokeWidth="4" />
          <line x1="145" y1="98" x2="145" y2="295" stroke="#1e293b" strokeWidth="4" />

          {/* Gate-Balken Markierung */}
          <g transform="translate(86, 61)">
            <circle r="7" fill={jumper?.light === "green" ? "#22c55e" : jumper?.light === "red" ? "#ef4444" : "#facc15"} />
            <rect x="-24" y="-32" width="68" height="22" rx="6" fill="#09101f" stroke="#38bdf8" strokeWidth="1.2" />
            <text x="10" y="-17" textAnchor="middle" fill="#e0f2fe" fontSize="11" fontWeight="700" fontFamily="monospace">
              GATE {jumper?.gate ?? "—"}
            </text>
          </g>

          {/* Schanzentisch-Markierung */}
          <line x1="228" y1="118" x2="228" y2="148" stroke="#38bdf8" strokeWidth="3" />
          <text x="228" y="108" textAnchor="middle" fill="#7dd3fc" fontSize="10" fontWeight="700">
            TISCH
          </text>

          {/* Schanzen-Hang (gefüllt) */}
          <path
            d="M 228 140 Q 345 158 475 210 T 675 276 L 740 278 L 740 305 L 228 305 Z"
            fill="url(#hillFill)"
            stroke="#3b557d"
            strokeWidth="2.5"
          />

          {/* Flugkurve bis zur To-Beat-Linie */}
          <path
            d={`M 228 118 Q ${(228 + tbPt.x) * 0.52} ${Math.min(108, tbPt.y - 68)} ${tbPt.x} ${tbPt.y}`}
            fill="none"
            stroke="url(#flightArc)"
            strokeWidth="2.5"
            strokeDasharray="6 5"
          />

          {/* K-Punkt-Linie (Blau) */}
          <line x1={kPt.x} y1={kPt.y - 10} x2={kPt.x} y2={kPt.y + 30} stroke="#38bdf8" strokeWidth="2.2" />
          <text x={kPt.x} y={kPt.y + 42} textAnchor="middle" fill="#7dd3fc" fontSize="10.5" fontWeight="700" fontFamily="monospace">
            K {kPoint}m
          </text>

          {/* HS-Linie (Rot) */}
          <line x1={hsPt.x} y1={hsPt.y - 10} x2={hsPt.x} y2={hsPt.y + 26} stroke="#f87171" strokeWidth="2.2" />
          <text x={hsPt.x} y={hsPt.y + 38} textAnchor="middle" fill="#fca5a5" fontSize="10.5" fontWeight="700" fontFamily="monospace">
            HS {hillSize}m
          </text>

          {/* Grüne To-Beat-Laserlinie */}
          <g filter="url(#glowGreen)">
            <line
              x1={tbPt.x}
              y1={tbPt.y - 24}
              x2={tbPt.x}
              y2={tbPt.y + 18}
              stroke="#22c55e"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <rect
              x={tbPt.x - 42}
              y={tbPt.y - 48}
              width="84"
              height="21"
              rx="6"
              fill="#052e16"
              stroke="#22c55e"
              strokeWidth="1.4"
            />
            <text
              x={tbPt.x}
              y={tbPt.y - 34}
              textAnchor="middle"
              fill="#86efac"
              fontSize="10.5"
              fontWeight="800"
              fontFamily="monospace"
            >
              TO BEAT {toBeat.toFixed(1)}m
            </text>
          </g>

          {/* 5 Windmesser-Stationen entlang der Schanze */}
          {data.windSensors.map((sensor) => {
            const x = 262 + sensor.positionPct * 425;
            const yBase = 62;
            const color = sensorColor(sensor.direction);
            const mag = Math.min(1, Math.abs(sensor.speedMs) / 2.2);
            const barH = Math.max(6, Math.round(mag * 36));
            const arrowUp = sensor.speedMs >= 0;

            return (
              <g key={sensor.id} transform={`translate(${x}, ${yBase})`}>
                {/* Mast-Linie runter zum Hang */}
                <line
                  x1="0"
                  y1="32"
                  x2="0"
                  y2={92 + sensor.positionPct * 115}
                  stroke={color}
                  strokeOpacity="0.25"
                  strokeDasharray="3 4"
                  strokeWidth="1.2"
                />

                {/* Sensor-Box */}
                <rect
                  x="-36"
                  y="-34"
                  width="72"
                  height="64"
                  rx="8"
                  fill="#0b1324"
                  stroke={color}
                  strokeOpacity="0.7"
                  strokeWidth="1.4"
                />

                {/* Sektor-Name */}
                <text x="0" y="-20" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontWeight="700">
                  W{sensor.id} · {sensor.label.slice(0, 9)}
                </text>

                {/* Wind-Balken + Richtungspfeil */}
                <rect x="-26" y={12 - barH / 2} width="8" height={barH} rx="3" fill={color} opacity="0.9" />
                <text x="-8" y="3" fill={color} fontSize="14" fontWeight="900">
                  {sensor.direction === "calm" ? "•" : arrowUp ? "↑" : "↓"}
                </text>

                {/* Wert in m/s */}
                <text
                  x="13"
                  y="3"
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize="11"
                  fontWeight="800"
                  fontFamily="monospace"
                >
                  {sensor.speedMs > 0 ? "+" : ""}
                  {sensor.speedMs.toFixed(2)}
                </text>
                <text x="8" y="19" textAnchor="middle" fill={color} fontSize="8.5" fontWeight="700">
                  {sensor.direction === "headwind"
                    ? "AUFWIND"
                    : sensor.direction === "tailwind"
                      ? "RÜCKEN"
                      : "STILL"}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Windkorridor-Balken + Wind-Trend der letzten Sprünge */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.1fr) minmax(0, 1fr)",
          gap: "0.75rem",
          marginTop: "0.75rem",
        }}
      >
        <div className="kpi-box">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="kpi-label">Windkorridor (Jury-Fenster)</span>
            <span className={`pill ${inCorridor ? "green" : "red"} num`}>
              {formatWind(data.windAverageMs)} {inCorridor ? "OK" : "AUSSERHALB"}
            </span>
          </div>
          <div
            style={{
              position: "relative",
              height: "14px",
              background: "#070b14",
              borderRadius: "999px",
              border: "1px solid var(--border)",
              marginTop: "0.55rem",
              overflow: "hidden",
            }}
          >
            {/* Erlaubter Korridor */}
            <div
              style={{
                position: "absolute",
                left: `${corridorLeft}%`,
                width: `${corridorWidth}%`,
                top: 0,
                bottom: 0,
                background: "rgba(34, 197, 94, 0.25)",
                borderLeft: "1px solid #22c55e",
                borderRight: "1px solid #22c55e",
              }}
            />
            {/* Null-Linie */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: 0,
                bottom: 0,
                width: "1px",
                background: "#64748b",
              }}
            />
            {/* Live-Nadel */}
            <div
              style={{
                position: "absolute",
                left: `calc(${needlePct}% - 4px)`,
                top: "1px",
                width: "8px",
                height: "10px",
                borderRadius: "999px",
                background: inCorridor ? "#38bdf8" : "#ef4444",
                boxShadow: "0 0 8px currentColor",
                transition: "left 0.35s ease",
              }}
            />
          </div>
          <div
            className="num muted-text"
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "0.7rem",
              marginTop: "0.3rem",
            }}
          >
            <span>-2.5 (Rückenwind)</span>
            <span>0.0</span>
            <span>+2.5 (Aufwind)</span>
          </div>
        </div>

        {/* Wind-Historie der letzten Sprünge */}
        <div className="kpi-box">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="kpi-label">Wind-Verlauf (letzte Sprünge)</span>
            <span className="muted-text" style={{ fontSize: "0.7rem" }}>
              Grün = Aufwind · Rot = Rückenwind
            </span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: "4px",
              height: "42px",
              marginTop: "0.35rem",
            }}
          >
            {(data.windHistory.slice(0, 10).reverse()).map((pt, idx) => {
              const h = Math.max(6, Math.min(38, Math.round((Math.abs(pt.windMs) / 2.0) * 36)));
              const col = pt.windMs > 0.1 ? "#22c55e" : pt.windMs < -0.1 ? "#ef4444" : "#64748b";
              return (
                <div
                  key={`${pt.bib}-${idx}`}
                  title={`${pt.name} (${pt.nation}): ${formatWind(pt.windMs)} (${pt.windComp > 0 ? "+" : ""}${pt.windComp} Pkt)`}
                  style={{
                    flex: 1,
                    height: `${h}px`,
                    background: col,
                    borderRadius: "3px 3px 0 0",
                    opacity: 0.85,
                  }}
                />
              );
            })}
            {data.windHistory.length === 0 && (
              <span className="muted-text" style={{ fontSize: "0.76rem" }}>
                Noch keine Sprung-Winddaten in diesem Durchgang.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
