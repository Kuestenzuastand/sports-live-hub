import type { F1TimingRow, MiniSectorColor, TyreCompound } from "../../../shared/formula1";

interface Props {
  rows: F1TimingRow[];
  driverA: number;
  driverB: number;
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
  onSelectDriverA,
  onSelectDriverB,
}: Props) {
  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">🏁 Live Timing Tower &amp; Minisektoren</h3>
          <div className="muted-text" style={{ fontSize: "0.75rem", marginTop: "0.15rem" }}>
            <span style={{ color: "#c084fc" }}>■</span> Lila = Session-Best ·{" "}
            <span style={{ color: "#22c55e" }}>■</span> Grün = Pers. Best ·{" "}
            <span style={{ color: "#facc15" }}>■</span> Gelb = Langsamer ·{" "}
            <span style={{ color: "#38bdf8" }}>■</span> Boxengasse · Klick auf <strong>A / B</strong> für Telemetrie-Vergleich
          </div>
        </div>
      </div>

      <div className="table-wrap" style={{ maxHeight: "620px" }}>
        <table className="data-table">
          <thead>
            <tr>
              <th className="center">A/B</th>
              <th className="right">Pos</th>
              <th>Fahrer</th>
              <th className="center">Reifen</th>
              <th className="right">Gap</th>
              <th className="right">Int</th>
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
              const rowCls = isA ? "row-selected-a" : isB ? "row-selected-b" : "";
              return (
                <tr key={r.driver.driverNumber} className={rowCls}>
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
                  </td>
                  <td>
                    <span className="team-bar" style={{ background: r.driver.teamColour }} />
                    <strong className="num">{r.driver.acronym}</strong>{" "}
                    <span className="muted-text" style={{ fontSize: "0.75rem" }}>
                      #{r.driver.driverNumber}
                    </span>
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
                  <td className="right num muted-text">{r.intervalText}</td>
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
