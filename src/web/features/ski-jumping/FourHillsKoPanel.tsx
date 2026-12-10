import { useMemo } from "react";
import type { SkiJumpingHillProfile } from "../../../shared/hills";
import type { SkiJumpingStandingRow } from "../../../shared/ski-jumping";
import { IconActivity, IconZap } from "../../components/Icons";
import { buildFourHillsKoBoard } from "./analytics";
import type { JumperMarker } from "./markers";

interface Props {
  hill: SkiJumpingHillProfile;
  rows: SkiJumpingStandingRow[];
  getMarker: (name: string) => JumperMarker | undefined;
}

export function FourHillsKoPanel({ hill, rows, getMarker }: Props) {
  const ko = useMemo(() => buildFourHillsKoBoard(rows, hill.hillSize), [rows, hill.hillSize]);
  const leaderPts = rows[0]?.totalPts ?? null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div className="grid-2">
        {/* 1. Lucky-Loser-Tabelle (Top 5 Cut-Linie) */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <IconZap size={15} /> Lucky Loser (Top-5 Cut)
              </h3>
              <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "0.14rem" }}>
                Die 5 punktbesten Duell-Verlierer erreichen das Finale ({ko.meterValue} Pkt/m)
              </div>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="right">#</th>
                  <th>Springer</th>
                  <th>NSA</th>
                  <th className="right">DG 1 Pkt</th>
                  <th className="right">Zum Cut</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {ko.luckyLosers.map((ll) => {
                  const mk = getMarker(ll.row.name);
                  const borderLeft = mk?.color
                    ? `4px solid ${mk.color}`
                    : mk?.isFavorite
                      ? "4px solid #facc15"
                      : undefined;
                  return (
                    <tr
                      key={ll.row.bib}
                      style={{
                        borderLeft,
                        borderBottom: ll.rank === 5 ? "2px dashed #ef4444" : undefined,
                        background: mk?.color ? `${mk.color}18` : undefined,
                      }}
                    >
                      <td className="right num">
                        <strong>{ll.rank}.</strong>
                      </td>
                      <td>
                        {mk?.isFavorite && <span style={{ color: "#fde047", marginRight: "4px" }}>★</span>}
                        <strong>{ll.row.name}</strong>
                      </td>
                      <td className="num">{ll.row.nation}</td>
                      <td className="right num">
                        <strong>{ll.points.toFixed(1)}</strong>
                      </td>
                      <td className="right num muted-text">
                        {ll.gapToCutPts >= 0 ? `+${ll.gapToCutPts.toFixed(1)}` : ll.gapToCutPts.toFixed(1)}
                      </td>
                      <td>
                        {ll.isQualified ? (
                          <span className="pill green" style={{ padding: "0.08rem 0.42rem" }}>
                            FINALE (LL)
                          </span>
                        ) : (
                          <span className="pill red" style={{ padding: "0.08rem 0.42rem" }}>
                            RAUS
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {ko.luckyLosers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="center muted-text" style={{ padding: "1.2rem" }}>
                      Noch keine K.O.-Ergebnisse im 1. Durchgang.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 2. Rückstand auf Platz 1 in METERN umgerechnet (Vierschanzentournee-Feeling!) */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <IconActivity size={15} /> Rückstand in Metern (Top 15)
              </h3>
              <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "0.14rem" }}>
                {hill.place} (HS{hill.hillSize}) · <strong>{ko.meterValue} Pkt = 1,0 m</strong>
              </div>
            </div>
          </div>

          <div className="table-wrap" style={{ maxHeight: "360px" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th className="right">Rk</th>
                  <th>Springer</th>
                  <th>NSA</th>
                  <th className="right">Punkte</th>
                  <th className="right">Diff (Pkt)</th>
                  <th className="right">Rückstand (m)</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 15).map((r) => {
                  const mk = getMarker(r.name);
                  const diffPts =
                    leaderPts !== null && r.totalPts !== null ? r.totalPts - leaderPts : r.diff;
                  const diffM = diffPts !== null ? diffPts / ko.meterValue : null;
                  return (
                    <tr
                      key={r.bib}
                      style={{
                        borderLeft: mk?.color
                          ? `4px solid ${mk.color}`
                          : mk?.isFavorite
                            ? "4px solid #facc15"
                            : undefined,
                        background: mk?.color ? `${mk.color}18` : undefined,
                      }}
                    >
                      <td className="right num">
                        <strong>{r.rank ?? "—"}</strong>
                      </td>
                      <td>
                        {mk?.isFavorite && <span style={{ color: "#fde047", marginRight: "4px" }}>★</span>}
                        <strong>{r.name}</strong>
                      </td>
                      <td className="num">{r.nation}</td>
                      <td className="right num">{r.totalPts?.toFixed(1) ?? "—"}</td>
                      <td className="right num muted-text">
                        {diffPts !== null ? (diffPts === 0 ? "0.0" : diffPts.toFixed(1)) : "—"}
                      </td>
                      <td className="right num" style={{ color: diffM === 0 ? "#86efac" : "#7dd3fc", fontWeight: 700 }}>
                        {diffM !== null ? (diffM === 0 ? "FÜHRT" : `${diffM.toFixed(1)} m`) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 3. K.O.-Duelle (Paarungen nach Quali/Startnummer) */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">
            <IconZap size={15} /> K.O.-Duelle ({ko.duels.length} Paarungen · #1 vs. #{rows.length})
          </h3>
          <span className="pill muted">Grün = Duell-Sieger (Finale)</span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))",
            gap: "0.6rem",
          }}
        >
          {ko.duels.map((d) => {
            const aWin = d.winnerBib === d.jumperA.bib;
            const bWin = d.winnerBib === d.jumperB.bib;
            const mkA = getMarker(d.jumperA.name);
            const mkB = getMarker(d.jumperB.name);
            return (
              <div
                key={d.duelNumber}
                style={{
                  background: "var(--bg-elev)",
                  border: "1px solid var(--border)",
                  borderRadius: "10px",
                  padding: "0.55rem 0.7rem",
                  fontSize: "0.8rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.7rem", color: "var(--muted)", marginBottom: "0.35rem" }}>
                  <span className="num">Duell #{d.duelNumber}</span>
                  {d.marginPts !== null && (
                    <span className="num">
                      +{d.marginPts.toFixed(1)} Pkt ({d.marginMeters?.toFixed(1)} m)
                    </span>
                  )}
                </div>

                {[
                  { j: d.jumperA, win: aWin, mk: mkA },
                  { j: d.jumperB, win: bWin, mk: mkB },
                ].map(({ j, win, mk }) => (
                  <div
                    key={j.bib}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "0.24rem 0.45rem",
                      borderRadius: "6px",
                      marginBottom: "2px",
                      background: win ? "rgba(34,197,94,0.14)" : "transparent",
                      borderLeft: mk?.color
                        ? `3px solid ${mk.color}`
                        : mk?.isFavorite
                          ? "3px solid #facc15"
                          : win
                            ? "3px solid #22c55e"
                            : "3px solid transparent",
                    }}
                  >
                    <span>
                      {mk?.isFavorite && <span style={{ color: "#fde047", marginRight: "3px" }}>★</span>}
                      <span className="num muted-text" style={{ marginRight: "4px" }}>
                        #{j.bib}
                      </span>
                      <strong style={{ color: win ? "#86efac" : "var(--text)" }}>{j.name}</strong>{" "}
                      <span className="muted-text num" style={{ fontSize: "0.72rem" }}>
                        {j.nation}
                      </span>
                    </span>
                    <span className="num" style={{ fontWeight: win ? 800 : 500 }}>
                      {(j.r1Pts ?? j.totalPts)?.toFixed(1) ?? "—"}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
