import { useMemo } from "react";
import type { F1Driver, F1SessionOverviewPayload, TyreCompound } from "../../../shared/formula1";
import { IconActivity } from "../../components/Icons";
import { computeGapEvolution } from "./f1SecondScreenAnalytics";

interface Props {
  data: F1SessionOverviewPayload;
  driverA: number;
  driverB: number;
  onSelectDriverA: (n: number) => void;
  onSelectDriverB: (n: number) => void;
}

const COMPOUND_COLOR: Record<TyreCompound, string> = {
  SOFT: "#ef4444",
  MEDIUM: "#facc15",
  HARD: "#e2e8f0",
  INTERMEDIATE: "#22c55e",
  WET: "#38bdf8",
  UNKNOWN: "#64748b",
};

export function GapEvolutionChart({
  data,
  driverA,
  driverB,
  onSelectDriverA,
  onSelectDriverB,
}: Props) {
  const drvA: F1Driver | undefined = data.drivers.find((d) => d.driverNumber === driverA);
  const drvB: F1Driver | undefined = data.drivers.find((d) => d.driverNumber === driverB);

  const evo = useMemo(
    () => computeGapEvolution(data.lapTimesByDriver, driverA, driverB, data.selectedLap),
    [data.lapTimesByDriver, driverA, driverB, data.selectedLap],
  );

  const W = 720;
  const H = 200;
  const PAD_L = 46;
  const PAD_R = 16;
  const PAD_T = 18;
  const PAD_B = 26;

  const { minY, maxY } = useMemo(() => {
    if (evo.points.length === 0) return { minY: -5, maxY: 5 };
    const vals = evo.points.map((p) => p.gapSec);
    const maxAbs = Math.max(2.5, ...vals.map((v) => Math.abs(v)));
    const pad = maxAbs * 0.14;
    return {
      minY: Math.min(-1.8, Math.min(...vals) - pad),
      maxY: Math.max(1.8, Math.max(...vals) + pad),
    };
  }, [evo.points]);

  const mapX = (lap: number) => {
    const span = Math.max(1, data.selectedLap - 1);
    return PAD_L + ((lap - 1) / span) * (W - PAD_L - PAD_R);
  };

  const mapY = (val: number) => {
    const span = Math.max(0.1, maxY - minY);
    return PAD_T + ((maxY - val) / span) * (H - PAD_T - PAD_B);
  };

  const zeroY = mapY(0);
  const drsTopY = mapY(Math.min(maxY, 1.0));
  const drsBotY = mapY(Math.max(minY, -1.0));
  const dirtyTopY = mapY(Math.min(maxY, 1.5));
  const dirtyBotY = mapY(Math.max(minY, -1.5));

  const polyPoints = evo.points.map((p) => `${mapX(p.lap).toFixed(1)},${mapY(p.gapSec).toFixed(1)}`).join(" ");

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">
            <IconActivity size={15} /> Gap-Evolution (Aufholjagd)
            {evo.inDrsRange && <span className="pill green">DRS (&lt; 1,0s)</span>}
          </h3>
          <div className="muted-text" style={{ fontSize: "0.73rem", marginTop: "0.14rem" }}>
            Über 0 = <strong>{drvA?.acronym ?? "A"}</strong> vorn · Unter 0 ={" "}
            <strong>{drvB?.acronym ?? "B"}</strong> vorn · Grüne Zone = DRS
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.45rem", alignItems: "center", flexWrap: "wrap" }}>
          <select
            value={driverA}
            onChange={(e) => onSelectDriverA(Number(e.target.value))}
            style={{ borderColor: "#38bdf8" }}
          >
            {data.timingRows.map((r) => (
              <option key={r.driver.driverNumber} value={r.driver.driverNumber}>
                A: P{r.position} {r.driver.acronym}
              </option>
            ))}
          </select>
          <span className="muted-text" style={{ fontSize: "0.78rem" }}>vs.</span>
          <select
            value={driverB}
            onChange={(e) => onSelectDriverB(Number(e.target.value))}
            style={{ borderColor: "#fb923c" }}
          >
            {data.timingRows.map((r) => (
              <option key={r.driver.driverNumber} value={r.driver.driverNumber}>
                B: P{r.position} {r.driver.acronym}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI-Zeile */}
      <div className="kpi-strip" style={{ marginBottom: "0.75rem" }}>
        <div className="kpi-box">
          <div className="kpi-label">Aktueller Abstand (R{data.selectedLap})</div>
          <div
            className="kpi-val num"
            style={{
              color:
                evo.latestGapSec === null
                  ? "var(--muted)"
                  : evo.latestGapSec >= 0
                    ? "#38bdf8"
                    : "#fb923c",
            }}
          >
            {evo.latestGapSec !== null
              ? `${evo.latestGapSec >= 0 ? "+" : ""}${evo.latestGapSec.toFixed(2)} s`
              : "—"}
          </div>
          <div className="muted-text" style={{ fontSize: "0.71rem" }}>
            {evo.latestGapSec === null
              ? "Keine gemeinsamen Runden"
              : evo.latestGapSec >= 0
                ? `${drvA?.acronym ?? "A"} vor ${drvB?.acronym ?? "B"}`
                : `${drvB?.acronym ?? "B"} vor ${drvA?.acronym ?? "A"}`}
          </div>
        </div>

        <div className="kpi-box">
          <div className="kpi-label">Aufhol-Trend (letzte 5L)</div>
          <div
            className="kpi-val num"
            style={{
              color:
                evo.closingRatePerLap === null
                  ? "var(--muted)"
                  : evo.closingRatePerLap < -0.05
                    ? "#86efac"
                    : evo.closingRatePerLap > 0.05
                      ? "#fca5a5"
                      : "#cbd5e1",
            }}
          >
            {evo.closingRatePerLap !== null
              ? `${evo.closingRatePerLap >= 0 ? "+" : ""}${evo.closingRatePerLap.toFixed(2)} s/L`
              : "—"}
          </div>
          <div className="muted-text" style={{ fontSize: "0.71rem" }}>
            {evo.closingRatePerLap === null
              ? "—"
              : evo.closingRatePerLap < -0.05
                ? "Verfolger holt auf!"
                : evo.closingRatePerLap > 0.05
                  ? "Führender zieht weg"
                  : "Abstand stabil"}
          </div>
        </div>

        <div className="kpi-box">
          <div className="kpi-label">Geschätzte Einhol-Runde</div>
          <div className="kpi-val num">
            {evo.latestGapSec !== null &&
            evo.closingRatePerLap !== null &&
            evo.closingRatePerLap < -0.08 &&
            Math.abs(evo.latestGapSec) > 0.8
              ? `in ~${Math.ceil((Math.abs(evo.latestGapSec) - 0.8) / Math.abs(evo.closingRatePerLap))} L`
              : evo.inDrsRange
                ? "Jetzt im DRS!"
                : "—"}
          </div>
          <div className="muted-text" style={{ fontSize: "0.71rem" }}>
            Ziel: DRS-Fenster (&lt; 1,0s)
          </div>
        </div>
      </div>

      {evo.points.length >= 2 ? (
        <div
          style={{
            background: "var(--bg-elev)",
            border: "1px solid var(--border)",
            borderRadius: "10px",
            padding: "0.45rem",
          }}
        >
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", height: "auto" }}>
            {/* Dirty-Air-Zone (+/- 1.5s) */}
            <rect
              x={PAD_L}
              y={dirtyTopY}
              width={W - PAD_L - PAD_R}
              height={Math.max(0, dirtyBotY - dirtyTopY)}
              fill="rgba(250, 204, 21, 0.08)"
            />
            {/* DRS-Zone (+/- 1.0s) */}
            <rect
              x={PAD_L}
              y={drsTopY}
              width={W - PAD_L - PAD_R}
              height={Math.max(0, drsBotY - drsTopY)}
              fill="rgba(34, 197, 94, 0.14)"
            />

            {/* Nulllinie (Gleichstand) */}
            <line
              x1={PAD_L}
              y1={zeroY}
              x2={W - PAD_R}
              y2={zeroY}
              stroke="#64748b"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />

            {/* Y-Achsen-Labels */}
            <text x="4" y={PAD_T + 8} fill="#38bdf8" fontSize="9.5" fontFamily="monospace">
              +{maxY.toFixed(1)}s
            </text>
            <text x="4" y={zeroY + 3} fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
              0.0s
            </text>
            <text x="4" y={H - PAD_B} fill="#fb923c" fontSize="9.5" fontFamily="monospace">
              {minY.toFixed(1)}s
            </text>

            {/* Pit-Stop-Linien */}
            {evo.points
              .filter((p) => p.pitA || p.pitB)
              .map((p) => {
                const x = mapX(p.lap);
                return (
                  <g key={`pit-${p.lap}`}>
                    <line
                      x1={x}
                      y1={PAD_T}
                      x2={x}
                      y2={H - PAD_B}
                      stroke={p.pitA ? "#38bdf8" : "#fb923c"}
                      strokeWidth="1"
                      strokeDasharray="2 3"
                      opacity="0.65"
                    />
                    <text
                      x={x + 2}
                      y={PAD_T + 9}
                      fill={p.pitA ? "#7dd3fc" : "#fdba74"}
                      fontSize="8.5"
                      fontFamily="monospace"
                    >
                      PIT {p.pitA && p.pitB ? "A+B" : p.pitA ? drvA?.acronym : drvB?.acronym}
                    </text>
                  </g>
                );
              })}

            {/* Gap-Kurve */}
            <polyline
              points={polyPoints}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />

            {/* Datenpunkte in Reifenfarbe von Fahrer A */}
            {evo.points.map((p) => (
              <circle
                key={p.lap}
                cx={mapX(p.lap)}
                cy={mapY(p.gapSec)}
                r={p.pitA || p.pitB ? 4 : 2.6}
                fill={COMPOUND_COLOR[p.compoundA]}
                stroke="#070b14"
                strokeWidth="0.9"
              >
                <title>
                  Runde {p.lap}: {p.gapSec >= 0 ? `${drvA?.acronym} +${p.gapSec}s` : `${drvB?.acronym} +${Math.abs(p.gapSec)}s`} (
                  {drvA?.acronym}: {p.compoundA} / {drvB?.acronym}: {p.compoundB})
                </title>
              </circle>
            ))}

            {/* X-Achsen-Labels */}
            <text x={PAD_L} y={H - 6} fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
              R1
            </text>
            <text x={W - PAD_R - 22} y={H - 6} fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
              R{data.selectedLap}
            </text>
          </svg>
        </div>
      ) : (
        <div className="muted-text" style={{ fontSize: "0.82rem" }}>
          Für diese beiden Fahrer liegen bis Runde {data.selectedLap} noch nicht genug gemeinsame Runden vor.
        </div>
      )}
    </div>
  );
}
