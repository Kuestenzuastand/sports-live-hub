import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  F1SessionOverviewPayload,
  F1SessionSummary,
} from "../../../shared/formula1";
import { LiveStatusBar, type LiveDataMode } from "../../components/LiveStatusBar";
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
  const [isFetching, setIsFetching] = useState<boolean>(false);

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

  const loadOverview = useCallback(async () => {
    setIsFetching(true);
    setError(null);
    try {
      const res = await getF1SessionOverview(sessionKey, selectedLap);
      setOverview(res);
      setSliderLap(null);
      const nums = new Set(res.drivers.map((d) => d.driverNumber));
      if (res.timingRows.length >= 2) {
        setDriverA((prev) => (nums.has(prev) ? prev : res.timingRows[0].driver.driverNumber));
        setDriverB((prev) => (nums.has(prev) ? prev : res.timingRows[1].driver.driverNumber));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
      setIsFetching(false);
    }
  }, [sessionKey, selectedLap]);

  useEffect(() => {
    setLoading(true);
    loadOverview();
  }, [loadOverview, reloadNonce]);

  // Automatischer 5-Sekunden-Live-Abruf, wenn eine F1-Session tatsächlich gerade läuft
  const f1LiveMode: LiveDataMode = useMemo(() => {
    if (overview?.isLiveSession) return overview.liveAuthConfigured ? "live" : "standby";
    return "archive";
  }, [overview]);

  const f1PollSec = f1LiveMode === "live" ? 5 : null;

  useEffect(() => {
    if (!f1PollSec) return;
    const id = window.setInterval(() => {
      loadOverview();
    }, f1PollSec * 1000);
    return () => window.clearInterval(id);
  }, [f1PollSec, loadOverview]);

  const sessionDateLabel = overview?.session.dateStart
    ? new Date(overview.session.dateStart).toLocaleDateString("de-DE")
    : "";

  return (
    <div>
      {/* Klare Live-Daten-Statusleiste */}
      <LiveStatusBar
        mode={f1LiveMode}
        isFetching={isFetching}
        lastUpdatedIso={overview?.fetchedAt ?? null}
        pollIntervalSec={f1PollSec}
        sourceLabel={
          overview
            ? `Formel 1 · ${overview.session.circuitShortName} (${overview.session.sessionName})`
            : "Formel 1 · OpenF1"
        }
        detailText={
          f1LiveMode === "live"
            ? "Echtzeit-Rennabruf aktiv"
            : f1LiveMode === "standby"
              ? "Session läuft – für F1-Echtzeitdaten OpenF1 Live-Token im Worker hinterlegen"
              : sessionDateLabel
                ? `Abgeschlossene Session vom ${sessionDateLabel}`
                : "Historische Session-Daten"
        }
        onRefresh={loadOverview}
      />

      {/* Steuerleiste: Saison, Session & Runden-Auswahl */}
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
          }}
          style={{ maxWidth: "360px" }}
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
                  setSliderLap(Number(e.target.value));
                }}
                style={{ width: "160px" }}
              />
            </div>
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
