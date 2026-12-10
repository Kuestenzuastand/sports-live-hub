import { useMemo } from "react";
import type { F1TimingRow, MiniSectorColor, TyreCompound } from "../../../shared/formula1";
import { MarkerControls } from "../ski-jumping/MarkerPopover";
import type { F1DriverMarker } from "./f1Markers";
import { computeDrsStatusMap } from "./f1SecondScreenAnalytics";

interface Props {
  rows: F1TimingRow[];
  driverA: number;
  driverB: number;
  isQualifying?: boolean;
  getMarker: (driverNumber: number) => F1DriverMarker | undefined;
  onToggleFavorite: (driverNumber: number) => void;
  onSetCustomColor: (driverNumber: number, color: string | null, label?: string) => void;
  onSelectDriverA: (driverNumber: number) => void;
  onSelectDriverB: (driverNumber: number) => void;
}

export function formatLapTime(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return "—";
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return mins > 0
    ? `${mins}:${rem.toFixed(3).padStart(6, "0")}`
    : `${rem.toFixed(3)}`;
}

export function compoundLetter(c: TyreCompound): string {
  switch (c) {
    case "SOFT": return "S";
    case "MEDIUM": return "M";
    case "HARD": return "H";
    case "INTERMEDIATE": return "I";
    case "WET": return "W";
    default: return "?";
  }
}

function MiniSectorBar({ segments, label }: { segments: MiniSectorColor[]; label: string }) {
  if (segments.length === 0) {
    return <span className="muted-text num">—</span>;
  }
  return (
    <span className="minisector-row" title={`${label}: ${segments.length} Minisektoren`}>
      {segments.map((col, idx) => (
        <span key={idx} className={`ms-seg ms-${col}`} />
      ))}
    </span>
  );
}

export function TimingTower({
  rows,
  driverA,
  driverB,
  isQualifying = false,
  getMarker,
  onToggleFavorite,
  onSetCustomColor,
  onSelectDriverA,
  onSelectDriverB,
}: Props) {
  const drsMap = useMemo(() => computeDrsStatusMap(rows), [rows]);
  const drsTrainCount = useMemo(() => {
    const leaders = new Set<string>();
    for (const s of drsMap.values()) {
      if (s.trainLength >= 3 && s.trainLeaderAcronym) leaders.add(s.trainLeaderAcronym);
    }
    return leaders.size;
  }, [drsMap]);

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">
            🏁 Live Timing Tower &amp; Minisektoren
            {isQualifying && <span className="pill red">QUALIFYING · Q1/Q2 CUT-LINES</span>}
            {!isQualifying && drsTrainCount > 0 && (
              <span className="pill green">🚆 {drsTrainCount} DRS-Zug aktiv</span>
            )}
          </h3>
          <div className="muted-text" style={{ fontSize: "0.75rem", marginTop: "0.15rem" }}>
            <strong>☆/●</strong> Favorit &amp; Wunschfarbe ·{" "}
            <span style={{ color: "#c084fc" }}>■</span> Lila = Best ·{" "}
            <span style={{ color: "#22c55e" }}>■</span> Grün = PB ·{" "}
            <span style={{ color: "#facc15" }}>■</span> Gelb ·{" "}
            <span style={{ color: "#38bdf8" }}>■</span> Pit · <strong>A/B</strong> Telemetrie
          </div>
        </div>
      </div>

      <div className="table-wrap" style={{ maxHeight: "620px" }}>
        <table className="data-table">
          <thead>
            <tr>
              <th className="center">Marker</th>
              <th className="center">A/B</th>
              <th className="right">Pos</th>
              <th>Fahrer</th>
              <th className="center">Reifen</th>
              <th className="right">Gap</th>
              <th className="right">Int / DRS</th>
              <th className="right">Letzte</th>
              <th className="right">Beste</th>
              <th>Sektor 1 (Mini)</th>
              <th>Sektor 2 (Mini)</th>
              <th>Sektor 3 (Mini)</th>
              <th className="right">Speed</th>
              <th className="right">Rejoin (Pit)</th>
              <th>Strategie</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isA = r.driver.driverNumber === driverA;
              const isB = r.driver.driverNumber === driverB;
              const mk = getMarker(r.driver.driverNumber);
              const drs = drsMap.get(r.driver.driverNumber);
              const isQualiCutRow = isQualifying && (r.position === 10 || r.position === 15);
              const rowCls = [
                isA ? "row-selected-a" : isB ? "row-selected-b" : "",
                isQualiCutRow ? "cut-line-row" : "",
              ]
                .filter(Boolean)
                .join(" ");
              const borderLeft = mk?.color
                ? `4px solid ${mk.color}`
                : mk?.isFavorite
                  ? "4px solid #facc15"
                  : undefined;
              const customBg = mk?.color
                ? `${mk.color}1e`
                : mk?.isFavorite
                  ? "rgba(250, 204, 21, 0.1)"
                  : undefined;

              return (
                <tr
                  key={r.driver.driverNumber}
                  className={rowCls}
                  style={{ borderLeft, background: customBg }}
                >
                  <td className="center">
                    <MarkerControls
                      name={`${r.driver.acronym} (${r.driver.fullName})`}
                      marker={mk}
                      onToggleFavorite={() => onToggleFavorite(r.driver.driverNumber)}
                      onSetCustomColor={(_n, col, lbl) =>
                        onSetCustomColor(r.driver.driverNumber, col, lbl)
                      }
                    />
                  </td>
                  <td className="center">
                    <div style={{ display: "inline-flex", gap: "3px" }}>
                      <button
                        className="btn"
                        style={{
                          padding: "0.12rem 0.36rem",
                          fontSize: "0.7rem",
                          background: isA ? "#38bdf8" : undefined,
                          color: isA ? "#062133" : undefined,
                        }}
                        onClick={() => onSelectDriverA(r.driver.driverNumber)}
                        title="Als Fahrer A für Telemetrie wählen"
                      >
                        A
                      </button>
                      <button
                        className="btn"
                        style={{
                          padding: "0.12rem 0.36rem",
                          fontSize: "0.7rem",
                          background: isB ? "#fb923c" : undefined,
                          color: isB ? "#260f03" : undefined,
                        }}
                        onClick={() => onSelectDriverB(r.driver.driverNumber)}
                        title="Als Fahrer B für Telemetrie wählen"
                      >
                        B
                      </button>
                    </div>
                  </td>
                  <td className="right num">
                    <strong>{r.position}</strong>
                    {isQualifying && r.position > 15 && (
                      <span
                        className="pill red"
                        style={{ marginLeft: "4px", padding: "0 0.28rem", fontSize: "0.62rem" }}
                        title="Q1 Ausscheidungszone"
                      >
                        OUT
                      </span>
                    )}
                    {isQualifying && r.position > 10 && r.position <= 15 && (
                      <span
                        className="pill yellow"
                        style={{ marginLeft: "4px", padding: "0 0.28rem", fontSize: "0.62rem" }}
                        title="Q2 Ausscheidungszone"
                      >
                        Q2
                      </span>
                    )}
                  </td>
                  <td>
                    <span className="team-bar" style={{ background: r.driver.teamColour }} />
                    <strong className="num">{r.driver.acronym}</strong>{" "}
                    <span className="muted-text" style={{ fontSize: "0.75rem" }}>
                      #{r.driver.driverNumber}
                    </span>
                    {mk?.label && (
                      <span
                        style={{
                          marginLeft: "5px",
                          fontSize: "0.65rem",
                          fontWeight: 800,
                          padding: "0.04rem 0.34rem",
                          borderRadius: "4px",
                          background: mk.color ?? "#facc15",
                          color: "#090d16",
                        }}
                      >
                        {mk.label}
                      </span>
                    )}
                    {r.inPit && (
                      <span className="pill blue" style={{ marginLeft: "0.35rem", padding: "0.05rem 0.38rem" }}>
                        PIT
                      </span>
                    )}
                  </td>
                  <td className="center">
                    <span
                      className={`tyre-badge tyre-${r.strategy.currentCompound}`}
                      title={`${r.strategy.currentCompound} (${r.strategy.tyreAgeLaps} Runden alt, ${r.pitCount} Stopps)`}
                    >
                      {compoundLetter(r.strategy.currentCompound)}
                    </span>
                    <span className="num muted-text" style={{ fontSize: "0.72rem", marginLeft: "0.3rem" }}>
                      {r.strategy.tyreAgeLaps}L
                    </span>
                  </td>
                  <td className="right num">{r.gapToLeaderText}</td>
                  <td className="right num">
                    <span className={drs?.inDrs ? "" : "muted-text"} style={{ color: drs?.inDrs ? "#86efac" : undefined }}>
                      {r.intervalText}
                    </span>
                    {!isQualifying && drs?.inDrs && (
                      <span
                        className="pill green"
                        style={{ marginLeft: "4px", padding: "0.02rem 0.34rem", fontSize: "0.64rem" }}
                        title={
                          drs.trainLength >= 3
                            ? `Teil eines ${drs.trainLength}-Auto-DRS-Zugs hinter ${drs.trainLeaderAcronym}`
                            : "Im DRS-Fenster (<= 1,0s)"
                        }
                      >
                        {drs.trainLength >= 3 ? `DRS·${drs.trainLength}` : "DRS"}
                      </span>
                    )}
                  </td>
                  <td className="right num">{formatLapTime(r.lastLapDuration)}</td>
                  <td className="right num muted-text">{formatLapTime(r.bestLapDuration)}</td>
                  <td>
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                      <span className="num muted-text" style={{ fontSize: "0.7rem" }}>
                        {r.s1 ? r.s1.toFixed(3) : "—"}
                      </span>
                      <MiniSectorBar segments={r.segmentsS1} label="Sektor 1" />
                    </div>
                  </td>
                  <td>
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                      <span className="num muted-text" style={{ fontSize: "0.7rem" }}>
                        {r.s2 ? r.s2.toFixed(3) : "—"}
                      </span>
                      <MiniSectorBar segments={r.segmentsS2} label="Sektor 2" />
                    </div>
                  </td>
                  <td>
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                      <span className="num muted-text" style={{ fontSize: "0.7rem" }}>
                        {r.s3 ? r.s3.toFixed(3) : "—"}
                      </span>
                      <MiniSectorBar segments={r.segmentsS3} label="Sektor 3" />
                    </div>
                  </td>
                  <td className="right num">{r.speedTrap ? `${r.speedTrap}` : "—"}</td>
                  <td className="right num">
                    {r.strategy.predictedRejoinPosNormal ? (
                      <span
                        title={`Normaler Stopp: P${r.strategy.predictedRejoinPosNormal} | VSC/SC: P${r.strategy.predictedRejoinPosVsc ?? "—"}`}
                      >
                        P{r.strategy.predictedRejoinPosNormal}
                        <span className="muted-text" style={{ fontSize: "0.72rem" }}>
                          {" "}
                          (VSC P{r.strategy.predictedRejoinPosVsc ?? "—"})
                        </span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                      {r.strategy.cleanAirNormal ? (
                        <span className="pill green" style={{ padding: "0.08rem 0.4rem" }}>
                          Clean Air
                        </span>
                      ) : (
                        <span className="pill yellow" style={{ padding: "0.08rem 0.4rem" }}>
                          Traffic
                        </span>
                      )}
                      {r.strategy.undercutThreatFrom.length > 0 && (
                        <span
                          className="pill red"
                          style={{ padding: "0.08rem 0.4rem" }}
                          title={`Undercut-Gefahr durch: ${r.strategy.undercutThreatFrom.join(", ")}`}
                        >
                          UC! {r.strategy.undercutThreatFrom[0]}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
