import { useMemo } from "react";
import type { SkiJumpingStandingRow } from "../../../shared/ski-jumping";
import { IconActivity } from "../../components/Icons";
import { computeInrunWindTrend } from "./analytics";

interface Props {
  rows: SkiJumpingStandingRow[];
}

export function InrunWindTrendChart({ rows }: Props) {
  const trend = useMemo(() => computeInrunWindTrend(rows), [rows]);

  const W = 700;
  const H = 165;
  const PAD_L = 46;
  const PAD_R = 46;
  const PAD_T = 16;
  const PAD_B = 24;

  const { minSpd, maxSpd, maxWindAbs } = useMemo(() => {
    const speeds = trend.points.map((p) => p.speedKmh).filter((v): v is number => v !== null);
    const winds = trend.points.map((p) => p.windMs).filter((v): v is number => v !== null);
    const minS = speeds.length ? Math.min(...speeds) - 0.5 : 88;
    const maxS = speeds.length ? Math.max(...speeds) + 0.5 : 94;
    const maxW = winds.length ? Math.max(0.8, ...winds.map((w) => Math.abs(w))) : 1.5;
    return { minSpd: minS, maxSpd: maxS, maxWindAbs: maxW };
  }, [trend.points]);

  if (trend.points.length < 3) {
    return null;
  }

  const n = trend.points.length;
  const mapX = (i: number) =>
    PAD_L + (i / Math.max(1, n - 1)) * (W - PAD_L - PAD_R);
  const mapSpeedY = (spd: number) =>
    PAD_T + ((maxSpd - spd) / Math.max(0.2, maxSpd - minSpd)) * (H - PAD_T - PAD_B);
  const midY = PAD_T + (H - PAD_T - PAD_B) / 2;
  const windBarHeight = (w: number) => (w / maxWindAbs) * ((H - PAD_T - PAD_B) * 0.44);

  const speedPolyline = trend.points
    .map((p, i) => (p.speedKmh !== null ? `${mapX(i).toFixed(1)},${mapSpeedY(p.speedKmh).toFixed(1)}` : null))
    .filter((s): s is string => s !== null)
    .join(" ");

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">
            <IconActivity size={15} /> Anlaufspur- &amp; Wind-Trend
          </h3>
          <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "0.14rem" }}>
            <span style={{ color: "#00d4ff" }}>━━</span> Anlauf (km/h) ·{" "}
            <span style={{ color: "#00d27a" }}>▮</span> Aufwind ·{" "}
            <span style={{ color: "#ff3b30" }}>▮</span> Rückenwind
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
          <span
            className={`pill ${
              trend.speedDeltaKmh !== null && trend.speedDeltaKmh <= -0.25
                ? "yellow"
                : trend.speedDeltaKmh !== null && trend.speedDeltaKmh >= 0.25
                  ? "green"
                  : "blue"
            }`}
          >
            {trend.speedSummary}
          </span>
          <span
            className={`pill ${
              trend.windDeltaMs !== null && trend.windDeltaMs >= 0.2
                ? "green"
                : trend.windDeltaMs !== null && trend.windDeltaMs <= -0.2
                  ? "red"
                  : "muted"
            }`}
          >
            {trend.windSummary}
          </span>
        </div>
      </div>

      <div
        style={{
          background: "var(--bg-elev)",
          border: "1px solid var(--border)",
          borderRadius: "10px",
          padding: "0.45rem",
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", height: "auto" }}>
          {/* Wind-Nulllinie */}
          <line
            x1={PAD_L}
            y1={midY}
            x2={W - PAD_R}
            y2={midY}
            stroke="#475569"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {/* Wind-Balken */}
          {trend.points.map((p, i) => {
            if (p.windMs === null) return null;
            const x = mapX(i);
            const bh = windBarHeight(p.windMs);
            const y = bh >= 0 ? midY - bh : midY;
            return (
              <rect
                key={`w-${p.bib}-${i}`}
                x={x - 5}
                y={y}
                width="10"
                height={Math.max(2, Math.abs(bh))}
                rx="2"
                fill={p.windMs >= 0 ? "rgba(34, 197, 94, 0.35)" : "rgba(239, 68, 68, 0.35)"}
              >
                <title>
                  #{p.bib} {p.name} ({p.nation}): Wind {p.windMs >= 0 ? "+" : ""}
                  {p.windMs.toFixed(2)} m/s
                </title>
              </rect>
            );
          })}

          {/* Anlaufgeschwindigkeits-Linie */}
          {speedPolyline && (
            <polyline
              points={speedPolyline}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          )}

          {/* Speed-Punkte */}
          {trend.points.map((p, i) => {
            if (p.speedKmh === null) return null;
            return (
              <circle
                key={`s-${p.bib}-${i}`}
                cx={mapX(i)}
                cy={mapSpeedY(p.speedKmh)}
                r="3.2"
                fill="#7dd3fc"
                stroke="#070b14"
                strokeWidth="1"
              >
                <title>
                  #{p.bib} {p.name}: {p.speedKmh.toFixed(1)} km/h · Weite {p.distM ?? "—"} m · Wind{" "}
                  {p.windMs !== null ? `${p.windMs >= 0 ? "+" : ""}${p.windMs.toFixed(2)} m/s` : "—"}
                </title>
              </circle>
            );
          })}

          {/* Linke Achse: km/h */}
          <text x="4" y={PAD_T + 8} fill="#7dd3fc" fontSize="9" fontFamily="monospace">
            {maxSpd.toFixed(1)}
          </text>
          <text x="4" y={H - PAD_B} fill="#7dd3fc" fontSize="9" fontFamily="monospace">
            {minSpd.toFixed(1)}
          </text>

          {/* Rechte Achse: Wind m/s */}
          <text x={W - PAD_R + 5} y={PAD_T + 8} fill="#86efac" fontSize="9" fontFamily="monospace">
            +{maxWindAbs.toFixed(1)}
          </text>
          <text x={W - PAD_R + 5} y={midY + 3} fill="#94a3b8" fontSize="9" fontFamily="monospace">
            0.0
          </text>
          <text x={W - PAD_R + 5} y={H - PAD_B} fill="#fca5a5" fontSize="9" fontFamily="monospace">
            -{maxWindAbs.toFixed(1)}
          </text>

          {/* X-Achse: Startnummern */}
          <text x={PAD_L} y={H - 6} fill="#94a3b8" fontSize="9" fontFamily="monospace">
            Bib #{trend.points[0].bib}
          </text>
          <text x={W - PAD_R - 38} y={H - 6} fill="#94a3b8" fontSize="9" fontFamily="monospace">
            Bib #{trend.points[n - 1].bib}
          </text>
        </svg>
      </div>
    </div>
  );
}
