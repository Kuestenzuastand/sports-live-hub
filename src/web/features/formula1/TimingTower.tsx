import { useMemo, useState } from "react";
import type { F1TimingRow, MiniSectorColor, TyreCompound } from "../../../shared/formula1";
import { IconActivity } from "../../components/Icons";
import { MARKER_COLOR_PRESETS } from "../ski-jumping/markers";
import type { F1DriverMarker } from "./f1Markers";
import { computeDrsStatusMap } from "./f1SecondScreenAnalytics";

interface Props {
  rows: F1TimingRow[];
  driverA: number;
  driverB: number;
  isQualifying?: boolean;
  expandedDriver?: number | null;
  onToggleExpand?: (driverNumber: number) => void;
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

/**
 * F1TV-inspirierter Broadcast Timing Tower:
 * - Kompakt & sofort lesbar am Handy und als Split-Screen-Tower am Desktop (0 horizontales Scrollen!)
 * - Klick/Tap auf jeden Fahrer öffnet den Inline-Telemetrie-Drawer (Minisektoren, Rejoin, Marker, A/B)
 */
export function TimingTower({
  rows,
  driverA,
  driverB,
  isQualifying = false,
  expandedDriver: controlledExpanded,
  onToggleExpand,
  getMarker,
  onToggleFavorite,
  onSetCustomColor,
  onSelectDriverA,
  onSelectDriverB,
}: Props) {
  const [localExpanded, setLocalExpanded] = useState<number | null>(null);
  const [tagDrafts, setTagDrafts] = useState<Record<number, string>>({});

  const expandedNum = controlledExpanded !== undefined ? controlledExpanded : localExpanded;
  const toggleRow = (num: number) => {
    if (onToggleExpand) onToggleExpand(num);
    else setLocalExpanded((prev) => (prev === num ? null : num));
  };

  const drsMap = useMemo(() => computeDrsStatusMap(rows), [rows]);
  const drsTrainCount = useMemo(() => {
    const leaders = new Set<string>();
    for (const s of drsMap.values()) {
      if (s.trainLength >= 3 && s.trainLeaderAcronym) leaders.add(s.trainLeaderAcronym);
    }
    return leaders.size;
  }, [drsMap]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.45rem", flexWrap: "wrap" }}>
        <h3 className="panel-title">
          <IconActivity size={15} /> Timing Tower
          <span className="pill muted num">{rows.length}</span>
        </h3>
        <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
          {isQualifying && <span className="pill red">Q1 / Q2 Cut</span>}
          {!isQualifying && drsTrainCount > 0 && (
            <span className="pill green">{drsTrainCount} DRS-Zug</span>
          )}
        </div>
      </div>

      <div className="lb-list">
        {rows.map((r) => {
          const dNum = r.driver.driverNumber;
          const isA = dNum === driverA;
          const isB = dNum === driverB;
          const isOpen = expandedNum === dNum;
          const mk = getMarker(dNum);
          const drs = drsMap.get(dNum);
          const isQualiCutRow = isQualifying && (r.position === 10 || r.position === 15);
          const accent = mk?.color ?? (mk?.isFavorite ? "#f5b82e" : r.driver.teamColour);
          const tagVal = tagDrafts[dNum] ?? mk?.label ?? "";

          return (
            <div
              key={dNum}
              className={`lb-item ${isQualiCutRow ? "cut-line" : ""}`}
              style={{
                background: mk?.color
                  ? `${mk.color}14`
                  : isA
                    ? "rgba(0, 212, 255, 0.07)"
                    : isB
                      ? "rgba(255, 138, 61, 0.07)"
                      : undefined,
              }}
            >
              <button type="button" className="lb-row" onClick={() => toggleRow(dNum)}>
                <div className="lb-left">
                  <span className={`lb-rank ${r.position <= 3 ? "top3" : ""}`}>
                    {r.position}
                  </span>
                  <span className="lb-color-bar" style={{ background: accent }} />
                  <div className="lb-identity">
                    <div className="lb-name-line">
                      {mk?.isFavorite && <span style={{ color: "#f5b82e" }}>★</span>}
                      <span className="num">{r.driver.acronym}</span>
                      {isA && <span className="pill blue" style={{ padding: "0 4px", fontSize: "0.58rem" }}>A</span>}
                      {isB && <span className="pill yellow" style={{ padding: "0 4px", fontSize: "0.58rem" }}>B</span>}
                      {r.inPit && <span className="pill blue" style={{ padding: "0 4px", fontSize: "0.58rem" }}>PIT</span>}
                      {!isQualifying && drs?.inDrs && (
                        <span className="pill green" style={{ padding: "0 4px", fontSize: "0.58rem" }}>
                          {drs.trainLength >= 3 ? `DRS·${drs.trainLength}` : "DRS"}
                        </span>
                      )}
                      {mk?.label && (
                        <span style={{ fontSize: "0.6rem", fontWeight: 700, padding: "1px 5px", borderRadius: 4, background: accent, color: "#06080d" }}>
                          {mk.label}
                        </span>
                      )}
                    </div>
                    <div className="lb-sub-line num">
                      <span>{r.driver.teamName}</span>
                      {r.lastLapDuration && <span>· {formatLapTime(r.lastLapDuration)}</span>}
                    </div>
                  </div>
                </div>

                <div className="lb-right">
                  <div>
                    <div className="lb-primary-val num" style={{ fontSize: "1.02rem" }}>
                      {r.gapToLeaderText}
                    </div>
                    <div className="lb-secondary-val num">
                      {r.intervalText !== "—" ? r.intervalText : `Pit → P${r.strategy.predictedRejoinPosNormal ?? "?"}`}
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                    <span
                      className={`tyre-badge tyre-${r.strategy.currentCompound}`}
                      title={`${r.strategy.currentCompound} (${r.strategy.tyreAgeLaps}L)`}
                    >
                      {compoundLetter(r.strategy.currentCompound)}
                    </span>
                    <span className="num muted-text" style={{ fontSize: "0.62rem" }}>
                      {r.strategy.tyreAgeLaps}L
                    </span>
                  </div>
                </div>
              </button>

              {/* Inline Pit-Wall Telemetry & Marker Drawer */}
              {isOpen && (
                <div className="lb-drawer">
                  <div className="lb-drawer-grid">
                    <div className="lb-metric">
                      <div className="kpi-label">Letzte</div>
                      <div className="num" style={{ fontWeight: 700, fontSize: "0.82rem" }}>
                        {formatLapTime(r.lastLapDuration)}
                      </div>
                    </div>
                    <div className="lb-metric">
                      <div className="kpi-label">Beste</div>
                      <div className="num" style={{ fontWeight: 700, fontSize: "0.82rem" }}>
                        {formatLapTime(r.bestLapDuration)}
                      </div>
                    </div>
                    <div className="lb-metric">
                      <div className="kpi-label">Speed Trap</div>
                      <div className="num" style={{ fontWeight: 700, fontSize: "0.82rem" }}>
                        {r.speedTrap ? `${r.speedTrap} km/h` : "—"}
                      </div>
                    </div>
                    <div className="lb-metric">
                      <div className="kpi-label">Pit Rejoin</div>
                      <div className="num" style={{ fontWeight: 700, fontSize: "0.82rem" }}>
                        P{r.strategy.predictedRejoinPosNormal ?? "—"} (VSC P{r.strategy.predictedRejoinPosVsc ?? "—"})
                      </div>
                    </div>
                  </div>

                  {/* Sektor 1 / 2 / 3 Minisektoren */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "0.45rem" }}>
                    <div className="lb-metric">
                      <div className="kpi-label">S1 · {r.s1 ? r.s1.toFixed(3) : "—"}</div>
                      <div style={{ marginTop: 3 }}><MiniSectorBar segments={r.segmentsS1} label="Sektor 1" /></div>
                    </div>
                    <div className="lb-metric">
                      <div className="kpi-label">S2 · {r.s2 ? r.s2.toFixed(3) : "—"}</div>
                      <div style={{ marginTop: 3 }}><MiniSectorBar segments={r.segmentsS2} label="Sektor 2" /></div>
                    </div>
                    <div className="lb-metric">
                      <div className="kpi-label">S3 · {r.s3 ? r.s3.toFixed(3) : "—"}</div>
                      <div style={{ marginTop: 3 }}><MiniSectorBar segments={r.segmentsS3} label="Sektor 3" /></div>
                    </div>
                  </div>

                  {/* Strategie-Badges + Marker + A/B Auswahl */}
                  <div className="lb-drawer-actions">
                    <span className={`pill ${r.strategy.cleanAirNormal ? "green" : "yellow"}`}>
                      {r.strategy.cleanAirNormal ? "Clean Air" : "Traffic"}
                    </span>
                    {r.strategy.undercutThreatFrom.length > 0 && (
                      <span className="pill red">Undercut: {r.strategy.undercutThreatFrom[0]}</span>
                    )}

                    <button
                      type="button"
                      className={`btn ${mk?.isFavorite ? "active-live" : ""}`}
                      onClick={() => onToggleFavorite(dNum)}
                      style={{ borderColor: mk?.isFavorite ? "#f5b82e" : undefined, color: mk?.isFavorite ? "#f5b82e" : undefined }}
                    >
                      {mk?.isFavorite ? "★ Favorit" : "☆ Favorit"}
                    </button>

                    <div className="swatch-row">
                      {MARKER_COLOR_PRESETS.map((p) => (
                        <button
                          key={p.hex}
                          type="button"
                          className={`swatch-dot ${mk?.color === p.hex ? "selected" : ""}`}
                          style={{ background: p.hex }}
                          title={p.name}
                          onClick={() => onSetCustomColor(dNum, p.hex, tagVal)}
                        />
                      ))}
                      <input
                        type="color"
                        value={mk?.color ?? "#ff281f"}
                        onChange={(e) => onSetCustomColor(dNum, e.target.value, tagVal)}
                        title="Freie Farbe"
                        style={{ width: 24, height: 22, padding: 0, border: "1px solid var(--border-bright)", borderRadius: 4, background: "transparent", cursor: "pointer" }}
                      />
                      {mk?.color && (
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: "0.18rem 0.42rem", fontSize: "0.7rem" }}
                          onClick={() => onSetCustomColor(dNum, null)}
                        >
                          Aus
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      placeholder="Tag (z.B. Rivale)"
                      value={tagVal}
                      maxLength={16}
                      onChange={(e) => {
                        const v = e.target.value;
                        setTagDrafts((prev) => ({ ...prev, [dNum]: v }));
                        if (mk?.color) onSetCustomColor(dNum, mk.color, v);
                      }}
                      style={{ width: "110px", padding: "0.22rem 0.45rem", fontSize: "0.73rem" }}
                    />

                    <div style={{ display: "inline-flex", gap: "4px", marginLeft: "auto" }}>
                      <button
                        type="button"
                        className="btn"
                        style={{
                          padding: "0.22rem 0.5rem",
                          fontSize: "0.72rem",
                          background: isA ? "#00d4ff" : undefined,
                          color: isA ? "#06080d" : undefined,
                        }}
                        onClick={() => onSelectDriverA(dNum)}
                      >
                        Fokus A
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{
                          padding: "0.22rem 0.5rem",
                          fontSize: "0.72rem",
                          background: isB ? "#ff8a3d" : undefined,
                          color: isB ? "#06080d" : undefined,
                        }}
                        onClick={() => onSelectDriverB(dNum)}
                      >
                        B
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
