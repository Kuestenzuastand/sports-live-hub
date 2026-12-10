import { useMemo, useState } from "react";
import type { F1SessionOverviewPayload, TyreCompound } from "../../../shared/formula1";
import { IconActivity, IconRadio, IconSliders, IconWind } from "../../components/Icons";
import { GapEvolutionChart } from "./GapEvolutionChart";
import { compoundLetter, formatLapTime } from "./TimingTower";

interface Props {
  data: F1SessionOverviewPayload;
  focusDriverNumber: number;
  compareDriverB: number;
  onSelectFocusDriver: (n: number) => void;
  onSelectCompareDriverB: (n: number) => void;
}

const COMPOUND_COLOR: Record<TyreCompound, string> = {
  SOFT: "#ef4444",
  MEDIUM: "#facc15",
  HARD: "#e2e8f0",
  INTERMEDIATE: "#22c55e",
  WET: "#38bdf8",
  UNKNOWN: "#64748b",
};

export function StrategyPanel({
  data,
  focusDriverNumber,
  compareDriverB,
  onSelectFocusDriver,
  onSelectCompareDriverB,
}: Props) {
  const [customPitLoss, setCustomPitLoss] = useState<number>(data.pitLossNormalSec);

  const focusRow = useMemo(
    () =>
      data.timingRows.find((r) => r.driver.driverNumber === focusDriverNumber) ??
      data.timingRows[0] ??
      null,
    [data.timingRows, focusDriverNumber],
  );

  // Live Pit-Window-Simulation mit anpassbarem Pit-Loss-Slider
  const customRejoin = useMemo(() => {
    if (!focusRow || focusRow.gapToLeaderSec === null) return null;
    const targetGap = focusRow.gapToLeaderSec + customPitLoss;
    const others = data.timingRows
      .filter((r) => r.driver.driverNumber !== focusRow.driver.driverNumber && r.gapToLeaderSec !== null)
      .sort((a, b) => (a.gapToLeaderSec as number) - (b.gapToLeaderSec as number));

    let ahead: typeof focusRow | null = null;
    let behind: typeof focusRow | null = null;
    let pos = 1;
    for (const o of others) {
      if ((o.gapToLeaderSec as number) <= targetGap) {
        pos += 1;
        ahead = o;
      } else if (!behind) {
        behind = o;
      }
    }
    const gapAhead = ahead && ahead.gapToLeaderSec !== null ? Number((targetGap - ahead.gapToLeaderSec).toFixed(2)) : null;
    const gapBehind = behind && behind.gapToLeaderSec !== null ? Number((behind.gapToLeaderSec - targetGap).toFixed(2)) : null;
    return {
      pos,
      ahead,
      behind,
      gapAhead,
      gapBehind,
      cleanAir: gapAhead === null || gapAhead >= 2.2,
    };
  }, [focusRow, customPitLoss, data.timingRows]);

  // Rundenzeiten-Verlauf des Fokus-Fahrers (Reifenabbau)
  const focusLaps = useMemo(() => {
    if (!focusRow) return [];
    const raw = data.lapTimesByDriver[focusRow.driver.driverNumber] ?? [];
    const clean = raw.filter((l) => !l.isPit && l.time > 50);
    if (clean.length === 0) return [];
    const sorted = [...clean.map((c) => c.time)].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    return clean.filter((c) => Math.abs(c.time - median) <= 6.5);
  }, [focusRow, data.lapTimesByDriver]);

  const degMin = focusLaps.length ? Math.min(...focusLaps.map((l) => l.time)) - 0.5 : 80;
  const degMax = focusLaps.length ? Math.max(...focusLaps.map((l) => l.time)) + 0.5 : 100;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      {/* Obere Reihe: Interaktiver Pit-Window / Undercut Rechner + Wetter & Race Control */}
      <div className="grid-f1-main">
        {/* Pit-Window & Undercut Simulator */}
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">
              <IconSliders size={15} /> Pit-Window &amp; Undercut
            </h3>
            <select
              value={focusRow?.driver.driverNumber ?? ""}
              onChange={(e) => onSelectFocusDriver(Number(e.target.value))}
            >
              {data.timingRows.map((r) => (
                <option key={r.driver.driverNumber} value={r.driver.driverNumber}>
                  P{r.position} · {r.driver.acronym} ({r.driver.teamName})
                </option>
              ))}
            </select>
          </div>

          {focusRow && customRejoin ? (
            <>
              <div style={{ marginBottom: "0.85rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", marginBottom: "0.3rem" }}>
                  <span className="muted-text">Angenommener Boxenstopp-Zeitverlust:</span>
                  <strong className="num">{customPitLoss.toFixed(1)} s</strong>
                </div>
                <input
                  type="range"
                  min={10}
                  max={30}
                  step={0.5}
                  value={customPitLoss}
                  onChange={(e) => setCustomPitLoss(Number(e.target.value))}
                  style={{ width: "100%" }}
                />
                <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.35rem" }}>
                  <button
                    className="btn"
                    style={{ fontSize: "0.75rem", padding: "0.24rem 0.55rem" }}
                    onClick={() => setCustomPitLoss(data.pitLossNormalSec)}
                  >
                    Normal ({data.pitLossNormalSec}s)
                  </button>
                  <button
                    className="btn"
                    style={{ fontSize: "0.75rem", padding: "0.24rem 0.55rem" }}
                    onClick={() => setCustomPitLoss(data.pitLossVscSec)}
                  >
                    VSC / SC ({data.pitLossVscSec}s)
                  </button>
                </div>
              </div>

              <div className="kpi-strip" style={{ marginBottom: "0.85rem" }}>
                <div className="kpi-box">
                  <div className="kpi-label">Rejoin bei Stopp jetzt</div>
                  <div className="kpi-val num" style={{ color: "#38bdf8" }}>
                    P{customRejoin.pos}
                  </div>
                  <div className="muted-text" style={{ fontSize: "0.73rem" }}>
                    aktuell P{focusRow.position}
                  </div>
                </div>

                <div className="kpi-box">
                  <div className="kpi-label">Verkehr / Luft</div>
                  <div
                    className="kpi-val"
                    style={{ color: customRejoin.cleanAir ? "#22c55e" : "#facc15", fontSize: "1.02rem" }}
                  >
                    {customRejoin.cleanAir ? "Clean Air" : "Traffic!"}
                  </div>
                  <div className="muted-text num" style={{ fontSize: "0.72rem" }}>
                    {customRejoin.ahead
                      ? `+${customRejoin.gapAhead}s hinter ${customRejoin.ahead.driver.acronym}`
                      : "Freie Fahrt vorn"}
                  </div>
                </div>

                <div className="kpi-box">
                  <div className="kpi-label">Vorsprung nach hinten</div>
                  <div className="kpi-val num">
                    {customRejoin.gapBehind !== null ? `+${customRejoin.gapBehind}s` : "—"}
                  </div>
                  <div className="muted-text" style={{ fontSize: "0.72rem" }}>
                    {customRejoin.behind ? `vor ${customRejoin.behind.driver.acronym}` : "Letzter in Runde"}
                  </div>
                </div>

                <div className="kpi-box">
                  <div className="kpi-label">Reifenabbau (Stint)</div>
                  <div
                    className="kpi-val num"
                    style={{
                      color:
                        focusRow.strategy.degSecPerLap !== null && focusRow.strategy.degSecPerLap > 0.08
                          ? "#fca5a5"
                          : "#86efac",
                    }}
                  >
                    {focusRow.strategy.degSecPerLap !== null
                      ? `${focusRow.strategy.degSecPerLap >= 0 ? "+" : ""}${focusRow.strategy.degSecPerLap.toFixed(3)}s/L`
                      : "—"}
                  </div>
                  <div className="muted-text" style={{ fontSize: "0.72rem" }}>
                    {focusRow.strategy.currentCompound} · {focusRow.strategy.tyreAgeLaps} Runden alt
                  </div>
                </div>
              </div>

              {/* Undercut-Signale */}
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                  marginBottom: "0.85rem",
                }}
              >
                {focusRow.strategy.undercutTargetAhead ? (
                  <span className="pill green">
                    🎯 Undercut-Fenster gegen {focusRow.strategy.undercutTargetAhead} offen
                  </span>
                ) : (
                  <span className="pill muted">Kein direktes Undercut-Ziel vorn (&gt; 2.8s)</span>
                )}
                {focusRow.strategy.undercutThreatFrom.length > 0 ? (
                  <span className="pill red">
                    ⚠️ Undercut-Gefahr von hinten: {focusRow.strategy.undercutThreatFrom.join(", ")}
                  </span>
                ) : (
                  <span className="pill muted">Keine akute Undercut-Gefahr von hinten</span>
                )}
              </div>

              {/* Reifenabbau-Kurve für Fokus-Fahrer */}
              <div className="kpi-box">
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.74rem", marginBottom: "0.3rem" }}>
                  <span className="kpi-label">
                    Rundenzeiten-Verlauf ({focusRow.driver.acronym}, bereinigt)
                  </span>
                  <span className="num muted-text">
                    {formatLapTime(degMin + 0.5)} – {formatLapTime(degMax - 0.5)}
                  </span>
                </div>
                {focusLaps.length >= 2 ? (
                  <svg viewBox="0 0 600 110" width="100%" style={{ display: "block", height: "110px" }}>
                    {focusLaps.map((pt, idx) => {
                      const x = 15 + ((pt.lap - 1) / Math.max(1, data.totalLaps - 1)) * 570;
                      const y =
                        100 - ((pt.time - degMin) / Math.max(0.1, degMax - degMin)) * 88;
                      return (
                        <circle
                          key={`${pt.lap}-${idx}`}
                          cx={x}
                          cy={y}
                          r="3.5"
                          fill={COMPOUND_COLOR[pt.compound]}
                        >
                          <title>
                            Runde {pt.lap}: {formatLapTime(pt.time)} ({pt.compound})
                          </title>
                        </circle>
                      );
                    })}
                  </svg>
                ) : (
                  <div className="muted-text" style={{ fontSize: "0.78rem" }}>
                    Zu wenig saubere Runden für Abbau-Diagramm.
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="muted-text">Keine Strategie-Daten verfügbar.</div>
          )}
        </div>

        {/* Wetter + Race Control */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div className="panel">
            <div className="panel-header">
              <h3 className="panel-title">
                <IconWind size={15} /> Streckenwetter
              </h3>
              <span
                className={`pill ${
                  data.weatherLatest && data.weatherLatest.rainfall > 0 ? "blue" : "green"
                }`}
              >
                {data.weatherLatest && data.weatherLatest.rainfall > 0 ? "Regen" : "Trocken"}
              </span>
            </div>
            {data.weatherLatest ? (
              <div className="kpi-strip">
                <div className="kpi-box">
                  <div className="kpi-label">Strecke</div>
                  <div className="kpi-val num" style={{ color: "#fb923c" }}>
                    {data.weatherLatest.trackTemp.toFixed(1)}°C
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Luft</div>
                  <div className="kpi-val num">{data.weatherLatest.airTemp.toFixed(1)}°C</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Feuchte</div>
                  <div className="kpi-val num">{data.weatherLatest.humidity.toFixed(0)}%</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Wind</div>
                  <div className="kpi-val num">
                    {data.weatherLatest.windSpeed.toFixed(1)} m/s
                  </div>
                  <div className="muted-text num" style={{ fontSize: "0.7rem" }}>
                    {data.weatherLatest.windDirection}°
                  </div>
                </div>
              </div>
            ) : (
              <div className="muted-text">Keine Wetterdaten verfügbar.</div>
            )}
          </div>

          <div className="panel">
            <div className="panel-header">
              <h3 className="panel-title">
                <IconRadio size={15} /> Race Control
              </h3>
              <span
                className={`pill ${
                  data.trackStatus === "GREEN"
                    ? "green"
                    : data.trackStatus === "RED"
                      ? "red"
                      : "yellow"
                }`}
              >
                {data.trackStatus}
              </span>
            </div>
            <div
              style={{
                maxHeight: "230px",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "0.4rem",
              }}
            >
              {data.raceControl.slice(0, 14).map((rc, i) => (
                <div
                  key={`${rc.date}-${i}`}
                  style={{
                    fontSize: "0.78rem",
                    padding: "0.45rem 0.6rem",
                    background: "var(--bg-elev)",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.15rem" }}>
                    <span className="num muted-text">
                      {rc.lapNumber ? `Runde ${rc.lapNumber}` : "Pre/Post"} · {rc.category}
                    </span>
                    {rc.flag && (
                      <span
                        className={`pill ${
                          rc.flag === "GREEN"
                            ? "green"
                            : rc.flag === "RED"
                              ? "red"
                              : "yellow"
                        }`}
                        style={{ padding: "0.02rem 0.38rem", fontSize: "0.68rem" }}
                      >
                        {rc.flag}
                      </span>
                    )}
                  </div>
                  <div>{rc.message}</div>
                </div>
              ))}
              {data.raceControl.length === 0 && (
                <div className="muted-text" style={{ fontSize: "0.82rem" }}>
                  Keine Race-Control-Meldungen bis zu dieser Runde.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Gap-Evolution-Kurve (Aufholjagd A vs. B) */}
      <GapEvolutionChart
        data={data}
        driverA={focusDriverNumber}
        driverB={compareDriverB}
        onSelectDriverA={onSelectFocusDriver}
        onSelectDriverB={onSelectCompareDriverB}
      />

      {/* Reifen-Stint-Matrix aller Fahrer */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">
            <IconActivity size={15} /> Reifen- &amp; Stint-Strategie (bis R{data.selectedLap})
          </h3>
          <div style={{ display: "flex", gap: "0.5rem", fontSize: "0.74rem" }}>
            {(["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET"] as TyreCompound[]).map((c) => (
              <span key={c} style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                <span
                  style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "2px",
                    background: COMPOUND_COLOR[c],
                    display: "inline-block",
                  }}
                />
                {c}
              </span>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
          {data.timingRows.map((row) => (
            <div
              key={row.driver.driverNumber}
              style={{
                display: "grid",
                gridTemplateColumns: "92px minmax(0, 1fr) 56px",
                alignItems: "center",
                gap: "0.6rem",
                fontSize: "0.8rem",
              }}
            >
              <div>
                <span className="num muted-text" style={{ marginRight: "0.3rem" }}>
                  P{row.position}
                </span>
                <span className="team-bar" style={{ background: row.driver.teamColour, height: "12px" }} />
                <strong className="num">{row.driver.acronym}</strong>
              </div>

              <div
                style={{
                  position: "relative",
                  height: "16px",
                  background: "var(--bg-elev)",
                  borderRadius: "4px",
                  overflow: "hidden",
                  border: "1px solid var(--border)",
                }}
              >
                {row.stints.map((st) => {
                  const clampedEnd = Math.min(data.selectedLap, st.lapEnd);
                  const leftPct = ((st.lapStart - 1) / Math.max(1, data.totalLaps)) * 100;
                  const widthPct =
                    ((Math.max(1, clampedEnd - st.lapStart + 1)) / Math.max(1, data.totalLaps)) *
                    100;
                  return (
                    <div
                      key={st.stintNumber}
                      title={`${row.driver.acronym} Stint ${st.stintNumber}: ${st.compound} (Runde ${st.lapStart}–${clampedEnd}, Alter Start: ${st.tyreAgeAtStart}L)`}
                      style={{
                        position: "absolute",
                        left: `${leftPct}%`,
                        width: `calc(${widthPct}% - 2px)`,
                        top: "2px",
                        bottom: "2px",
                        background: COMPOUND_COLOR[st.compound],
                        borderRadius: "3px",
                        color: st.compound === "HARD" || st.compound === "MEDIUM" ? "#0f172a" : "#fff",
                        fontSize: "0.66rem",
                        fontWeight: 800,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      {widthPct > 7 ? `${compoundLetter(st.compound)} (${clampedEnd - st.lapStart + 1}L)` : ""}
                    </div>
                  );
                })}
              </div>

              <div className="right num muted-text" style={{ fontSize: "0.73rem" }}>
                {row.pitCount} Stop{row.pitCount === 1 ? "" : "s"}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
