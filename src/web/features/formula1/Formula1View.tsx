import { useEffect, useState } from "react";
import type {
  F1SessionOverviewPayload,
  F1SessionSummary,
} from "../../../shared/formula1";
import { getF1SessionOverview, getF1Sessions } from "../../lib/api";
import { TimingTower } from "./TimingTower";
import { TelemetryCompare } from "./TelemetryCompare";
import { StrategyPanel } from "./StrategyPanel";
import { TrackMap } from "./TrackMap";

export function Formula1View() {
  const [year, setYear] = useState<number>(2026);
  const [sessions, setSessions] = useState<F1SessionSummary[]>([]);
  const [sessionKey, setSessionKey] = useState<number>(11436); // Abu Dhabi GP 2026 Race
  const [selectedLap, setSelectedLap] = useState<number | null>(null);
  const [sliderLap, setSliderLap] = useState<number | null>(null);
  const [overview, setOverview] = useState<F1SessionOverviewPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [subTab, setSubTab] = useState<"timing" | "telemetry" | "strategy">("timing");

  const [driverA, setDriverA] = useState<number>(1);
  const [driverB, setDriverB] = useState<number>(4);
  const [replaying, setReplaying] = useState<boolean>(false);

  // Sessions eines Jahres laden
  useEffect(() => {
    let cancelled = false;
    getF1Sessions(year)
      .then((res) => {
        if (cancelled) return;
        setSessions(res.sessions);
        if (res.sessions.length > 0) {
          const preferred =
            res.sessions.find((s) => s.sessionName.toLowerCase() === "race") ?? res.sessions[0];
          setSessionKey(preferred.sessionKey);
          setSelectedLap(null);
          setReplaying(false);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [year]);

  // Debounce für den Runden-Slider (damit schnelles Ziehen nicht 20 Requests auslöst)
  useEffect(() => {
    if (sliderLap === null) return;
    const t = window.setTimeout(() => setSelectedLap(sliderLap), 200);
    return () => window.clearTimeout(t);
  }, [sliderLap]);

  // Session-Übersicht + Timing + Strategie laden
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getF1SessionOverview(sessionKey, selectedLap)
      .then((res) => {
        if (cancelled) return;
        setOverview(res);
        setSliderLap(null);
        setLoading(false);
        const nums = new Set(res.drivers.map((d) => d.driverNumber));
        if (res.timingRows.length >= 2) {
          if (!nums.has(driverA)) setDriverA(res.timingRows[0].driver.driverNumber);
          if (!nums.has(driverB)) setDriverB(res.timingRows[1].driver.driverNumber);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sessionKey, selectedLap, reloadNonce]);

  // Runden-Replay-Timer (schaltet im Replay-Modus alle 3.5s eine Runde weiter)
  useEffect(() => {
    if (!replaying || !overview) return;
    const id = window.setInterval(() => {
      setSelectedLap((prev) => {
        const cur = prev ?? 1;
        if (cur >= overview.totalLaps) {
          setReplaying(false);
          return overview.totalLaps;
        }
        return cur + 1;
      });
    }, 3500);
    return () => window.clearInterval(id);
  }, [replaying, overview?.totalLaps]);

  return (
    <div>
      {/* Steuerleiste: Saison, Session & Runden-Replay */}
      <div className="controls-bar">
        <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
          <option value={2026}>Saison 2026</option>
          <option value={2025}>Saison 2025</option>
          <option value={2024}>Saison 2024</option>
        </select>

        <select
          value={sessionKey}
          onChange={(e) => {
            setSessionKey(Number(e.target.value));
            setSelectedLap(null);
            setReplaying(false);
          }}
          style={{ maxWidth: "340px" }}
        >
          {sessions.length === 0 && (
            <option value={11436}>Abu Dhabi GP 2026 – Race</option>
          )}
          {sessions.map((s) => (
            <option key={s.sessionKey} value={s.sessionKey}>
              {s.countryName} ({s.circuitShortName}) – {s.sessionName}
            </option>
          ))}
        </select>

        {overview && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.55rem",
              marginLeft: "auto",
              flexWrap: "wrap",
            }}
          >
            <button
              className={`btn ${replaying ? "active-sim" : ""}`}
              onClick={() => {
                if (!replaying && (selectedLap === null || selectedLap >= overview.totalLaps)) {
                  setSelectedLap(1);
                }
                setReplaying((r) => !r);
              }}
            >
              {replaying ? "⏸ Replay pausieren" : "▶ Runden-Replay"}
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
              <span className="num" style={{ fontSize: "0.82rem", fontWeight: 700 }}>
                Runde {sliderLap ?? overview.selectedLap} / {overview.totalLaps}
              </span>
              <input
                type="range"
                min={1}
                max={overview.totalLaps}
                value={sliderLap ?? overview.selectedLap}
                onChange={(e) => {
                  setReplaying(false);
                  setSliderLap(Number(e.target.value));
                }}
                style={{ width: "145px" }}
              />
            </div>

            <span
              className={`pill ${overview.liveAuthConfigured ? "green" : "blue"}`}
              title={
                overview.liveAuthConfigured
                  ? "OpenF1 Live-Auth im Worker aktiv"
                  : "OpenF1 Free aktiv (alle abgeschlossenen Sessions & Replay kostenlos; für Live-Rennen 2027 kann später ein OpenF1-Token im Worker hinterlegt werden)"
              }
            >
              {overview.liveAuthConfigured ? "OpenF1 Live-Token OK" : "OpenF1 Free / Replay"}
            </span>
          </div>
        )}
      </div>

      {/* Sub-Navigation */}
      <div className="sub-tabs">
        <button
          className={`sub-tab ${subTab === "timing" ? "active" : ""}`}
          onClick={() => setSubTab("timing")}
        >
          🏁 Timing, Trackmap &amp; Minisektoren
        </button>
        <button
          className={`sub-tab ${subTab === "telemetry" ? "active" : ""}`}
          onClick={() => setSubTab("telemetry")}
        >
          📈 Runden-Telemetrie &amp; Zoom (2 Fahrer)
        </button>
        <button
          className={`sub-tab ${subTab === "strategy" ? "active" : ""}`}
          onClick={() => setSubTab("strategy")}
        >
          🧠 Strategie, Pit-Window, Reifen &amp; Wetter
        </button>
      </div>

      {error && (
        <div className="err-banner" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}>
          <span>OpenF1 Hinweis: {error}</span>
          <button className="btn" onClick={() => setReloadNonce((n) => n + 1)}>
            ↻ Erneut laden
          </button>
        </div>
      )}

      {loading && !overview ? (
        <div className="panel muted-text">
          Lade F1-Session-Daten (Fahrer, Runden, Minisektoren, Stints, Boxenstopps, Wetter)…
        </div>
      ) : overview ? (
        <>
          {subTab === "timing" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <TrackMap
                sessionKey={overview.session.sessionKey}
                selectedLap={overview.selectedLap}
                timingRows={overview.timingRows}
                driverA={driverA}
                driverB={driverB}
                trackStatus={overview.trackStatus}
                onSelectDriverA={setDriverA}
                onSelectDriverB={setDriverB}
              />
              <TimingTower
                rows={overview.timingRows}
                driverA={driverA}
                driverB={driverB}
                onSelectDriverA={(n) => setDriverA(n)}
                onSelectDriverB={(n) => setDriverB(n)}
              />
            </div>
          )}

          {subTab === "telemetry" && (
            <TelemetryCompare
              sessionKey={overview.session.sessionKey}
              drivers={overview.drivers}
              totalLaps={overview.totalLaps}
              driverA={driverA}
              driverB={driverB}
              defaultLap={Math.max(2, Math.min(overview.totalLaps, overview.selectedLap))}
              onSelectDriverA={setDriverA}
              onSelectDriverB={setDriverB}
            />
          )}

          {subTab === "strategy" && (
            <StrategyPanel
              data={overview}
              focusDriverNumber={driverA}
              onSelectFocusDriver={setDriverA}
            />
          )}
        </>
      ) : null}
    </div>
  );
}
