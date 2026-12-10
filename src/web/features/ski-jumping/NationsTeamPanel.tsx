import { useMemo, useState } from "react";
import type { SkiJumpingStandingRow } from "../../../shared/ski-jumping";
import { IconGlobe } from "../../components/Icons";
import { computeNationsTeamStandings } from "./analytics";

interface Props {
  rows: SkiJumpingStandingRow[];
  hillSize: number;
  selectedNations: string[];
  onToggleNation: (nat: string) => void;
}

export function NationsTeamPanel({
  rows,
  hillSize,
  selectedNations,
  onToggleNation,
}: Props) {
  const [mode, setMode] = useState<"team4" | "super2">("team4");
  const nations = useMemo(
    () => computeNationsTeamStandings(rows, hillSize),
    [rows, hillSize],
  );

  const sortedNations = useMemo(() => {
    const copy = [...nations];
    if (mode === "super2") {
      copy.sort((a, b) => b.top2Points - a.top2Points);
    }
    return copy;
  }, [nations, mode]);

  if (sortedNations.length === 0) return null;

  const leaderPts =
    mode === "super2" ? sortedNations[0].top2Points : sortedNations[0].top4Points;

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">
            <IconGlobe size={15} /> Nationen- &amp; Team-Wertung
          </h3>
          <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "0.14rem" }}>
            Beste {mode === "team4" ? "4 Springer (Team)" : "2 Springer (Super-Team)"} je Nation · Klick markiert Nation
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.35rem" }}>
          <button
            type="button"
            className={`btn ${mode === "team4" ? "primary" : ""}`}
            style={{ fontSize: "0.74rem", padding: "0.24rem 0.55rem" }}
            onClick={() => setMode("team4")}
          >
            Team (Top 4)
          </button>
          <button
            type="button"
            className={`btn ${mode === "super2" ? "primary" : ""}`}
            style={{ fontSize: "0.74rem", padding: "0.24rem 0.55rem" }}
            onClick={() => setMode("super2")}
          >
            Super-Team (Top 2)
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th className="right">Rk</th>
              <th>Nation</th>
              <th className="right">Starter</th>
              <th className="right">Bester</th>
              <th className="right">{mode === "team4" ? "Top-4 Pkt" : "Top-2 Pkt"}</th>
              <th className="right">Diff</th>
              <th>Athleten im Feld</th>
            </tr>
          </thead>
          <tbody>
            {sortedNations.slice(0, 10).map((n, idx) => {
              const pts = mode === "super2" ? n.top2Points : n.top4Points;
              const diff = Number((leaderPts - pts).toFixed(1));
              const isSelected = selectedNations.includes(n.nation);
              return (
                <tr
                  key={n.nation}
                  onClick={() => onToggleNation(n.nation)}
                  style={{
                    cursor: "pointer",
                    background: isSelected ? "rgba(56, 189, 248, 0.12)" : undefined,
                  }}
                >
                  <td className="right num">
                    <strong>{idx + 1}.</strong>
                  </td>
                  <td>
                    <strong className="num">{n.nation}</strong>
                    {isSelected && (
                      <span className="pill blue" style={{ marginLeft: "6px", padding: "0.02rem 0.35rem", fontSize: "0.65rem" }}>
                        Markiert
                      </span>
                    )}
                  </td>
                  <td className="right num muted-text">{n.athletes.length}</td>
                  <td className="right num">P{n.bestRank ?? "—"}</td>
                  <td className="right num">
                    <strong>{pts.toFixed(1)}</strong>
                  </td>
                  <td className="right num muted-text">
                    {diff === 0 ? "FÜHRT" : `-${diff.toFixed(1)}`}
                  </td>
                  <td style={{ fontSize: "0.76rem", color: "#cbd5e1", whiteSpace: "normal" }}>
                    {n.athletes.slice(0, 5).map((a, ai) => (
                      <span key={a.bib} style={{ marginRight: "0.55rem", display: "inline-block" }}>
                        <span className="num muted-text">P{a.rank ?? "—"}</span> {a.name.split(" ")[0]}
                        {ai < Math.min(4, n.athletes.length - 1) ? "," : ""}
                      </span>
                    ))}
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
