import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  F1SessionOverviewPayload,
  F1SessionSummary,
} from "../../../shared/formula1";
import { LiveStatusBar, type LiveDataMode } from "../../components/LiveStatusBar";
import { getF1SessionOverview, getF1Sessions } from "../../lib/api";
import {
  playAlertTone,
  useTvDelayBuffer,
  type AlertNotice,
} from "../../lib/secondScreen";
import { useF1DriverMarkers } from "./f1Markers";
import { isQualifyingSession } from "./f1SecondScreenAnalytics";
import { StrategyPanel } from "./StrategyPanel";
import { TeamRadioPanel } from "./TeamRadioPanel";
import { TelemetryCompare } from "./TelemetryCompare";
import { TimingTower } from "./TimingTower";
import { TrackMap } from "./TrackMap";

interface Props {
  tvDelaySec: number;
  onChangeTvDelaySec: (sec: number) => void;
  audioAlertsEnabled: boolean;
  onToggleAudioAlerts: () => void;
  tvMode: boolean;
}

export function Formula1View({
  tvDelaySec,
  onChangeTvDelaySec,
  audioAlertsEnabled,
  onToggleAudioAlerts,
  tvMode,
}: Props) {
  const [year, setYear] = useState<number>(2026);
  const [sessions, setSessions] = useState<F1SessionSummary[]>([]);
  const [sessionKey, setSessionKey] = useState<number>(11436); // Abu Dhabi GP 2026 Race
  const [selectedLap, setSelectedLap] = useState<number | null>(null);
  const [sliderLap, setSliderLap] = useState<number | null>(null);
  const [rawOverview, setRawOverview] = useState<F1SessionOverviewPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [subTab, setSubTab] = useState<"timing" | "telemetry" | "strategy" | "radio">("timing");

  const [driverA, setDriverA] = useState<number>(1);
  const [driverB, setDriverB] = useState<number>(4);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [activeAlert, setActiveAlert] = useState<AlertNotice | null>(null);

  const { markers, getMarker, toggleFavorite, setCustomColor, clearAllMarkers } =
    useF1DriverMarkers();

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

  // Debounce für den Runden-Slider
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
      setRawOverview(res);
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

  const f1LiveMode: LiveDataMode = useMemo(() => {
    if (rawOverview?.isLiveSession) return rawOverview.liveAuthConfigured ? "live" : "standby";
    return "archive";
  }, [rawOverview]);

  const f1PollSec = f1LiveMode === "live" ? 5 : null;

  useEffect(() => {
    if (!f1PollSec) return;
    const id = window.setInterval(() => {
      loadOverview();
    }, f1PollSec * 1000);
    return () => window.clearInterval(id);
  }, [f1PollSec, loadOverview]);

  // TV-Delay Spoiler-Schutz-Puffer für Live-Sessions
  const {
    displayedData: overview,
    pendingSnapshots,
    isHoldingForDelay,
  } = useTvDelayBuffer(
    rawOverview,
    tvDelaySec,
    f1LiveMode === "live",
    `f1-${sessionKey}-${selectedLap ?? "latest"}`,
  );

  // Audio-Alerts bei Safety Car / VSC / Red Flag oder Boxenstopp eines markierten Fahrers
  const prevTrackStatusRef = useRef<string | null>(null);
  const prevPitsByMarkedRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    if (!overview) return;
    const prevStatus = prevTrackStatusRef.current;
    if (
      prevStatus &&
      prevStatus !== overview.trackStatus &&
      (overview.trackStatus === "SC" ||
        overview.trackStatus === "VSC" ||
        overview.trackStatus === "RED")
    ) {
      if (audioAlertsEnabled) playAlertTone("safety");
      setActiveAlert({
        id: `status-${overview.trackStatus}-${Date.now()}`,
        kind: "safety",
        title:
          overview.trackStatus === "RED"
            ? "ROTE FLAGGE!"
            : overview.trackStatus === "SC"
              ? "SAFETY CAR ausgelöst!"
              : "VIRTUAL SAFETY CAR (VSC)!",
        detail: `Runde ${overview.selectedLap} · Pit-Fenster prüfen!`,
        createdAt: Date.now(),
      });
    }
    prevTrackStatusRef.current = overview.trackStatus;

    // Boxenstopp eines markierten Fahrers erkennen
    for (const row of overview.timingRows) {
      const mk = getMarker(row.driver.driverNumber);
      if (!mk?.isFavorite && !mk?.color) continue;
      const prevCount = prevPitsByMarkedRef.current.get(row.driver.driverNumber);
      if (prevCount !== undefined && row.pitCount > prevCount) {
        if (audioAlertsEnabled) playAlertTone("pit");
        setActiveAlert({
          id: `pit-${row.driver.driverNumber}-${row.pitCount}`,
          kind: "pit",
          title: `Boxenstopp: ${row.driver.acronym} (${row.driver.fullName})`,
          detail: `Stopp #${row.pitCount} · neuer Reifen: ${row.strategy.currentCompound}`,
          createdAt: Date.now(),
        });
      }
      prevPitsByMarkedRef.current.set(row.driver.driverNumber, row.pitCount);
    }
  }, [overview, audioAlertsEnabled, getMarker]);

  const pinnedMarkedRows = useMemo(() => {
    if (!overview) return [];
    return overview.timingRows
      .map((row) => ({ row, marker: getMarker(row.driver.driverNumber) }))
      .filter((x) => Boolean(x.marker?.isFavorite || x.marker?.color));
  }, [overview, getMarker]);

  const isQualifying = overview
    ? isQualifyingSession(overview.session.sessionName, overview.session.sessionType)
    : false;

  const sessionDateLabel = overview?.session.dateStart
    ? new Date(overview.session.dateStart).toLocaleDateString("de-DE")
    : "";

  return (
    <div>
      {/* Klare Live-Daten-Statusleiste inkl. TV-Delay Spoiler-Schutz & Audio-Alerts */}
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
        tvDelaySec={tvDelaySec}
        onChangeTvDelaySec={onChangeTvDelaySec}
        pendingSnapshots={pendingSnapshots}
        isHoldingForDelay={isHoldingForDelay}
        audioAlertsEnabled={audioAlertsEnabled}
        onToggleAudioAlerts={onToggleAudioAlerts}
        activeAlert={activeAlert}
        onDismissAlert={() => setActiveAlert(null)}
      />

      {/* Gepinnte Favoriten & Farb-Marker-Leiste (Formel 1) */}
      {pinnedMarkedRows.length > 0 && (
        <div
          className="panel"
          style={{
            marginBottom: "0.85rem",
            padding: "0.68rem 0.9rem",
            borderColor: "rgba(250, 204, 21, 0.35)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.45rem",
              gap: "0.5rem",
            }}
          >
            <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#fde047" }}>
              ★ Deine markierten Fahrer ({pinnedMarkedRows.length})
            </span>
            {!tvMode && (
              <button
                className="btn"
                style={{ fontSize: "0.7rem", padding: "0.18rem 0.5rem" }}
                onClick={clearAllMarkers}
                title={`Alle ${Object.keys(markers).length} gespeicherten F1-Marker löschen`}
              >
                Alle F1-Marker zurücksetzen
              </button>
            )}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            {pinnedMarkedRows.map(({ row, marker }) => {
              const accent = marker?.color ?? "#facc15";
              return (
                <div
                  key={row.driver.driverNumber}
                  onClick={() => setDriverA(row.driver.driverNumber)}
                  title="Klick: Als Fahrer A fokussieren"
                  style={{
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.55rem",
                    padding: "0.38rem 0.65rem",
                    background: `${accent}1a`,
                    border: `1px solid ${accent}88`,
                    borderLeft: `4px solid ${accent}`,
                    borderRadius: "8px",
                    fontSize: "0.8rem",
                  }}
                >
                  <strong className="num">P{row.position}</strong>
                  <span>
                    {marker?.isFavorite && <span style={{ color: "#fde047", marginRight: "3px" }}>★</span>}
                    <strong className="num">{row.driver.acronym}</strong>
                  </span>
                  {marker?.label && (
                    <span
                      style={{
                        fontSize: "0.66rem",
                        fontWeight: 800,
                        padding: "0.05rem 0.36rem",
                        borderRadius: "4px",
                        background: accent,
                        color: "#090d16",
                      }}
                    >
                      {marker.label}
                    </span>
                  )}
                  <span className="num muted-text">
                    {row.gapToLeaderText} · {row.strategy.currentCompound[0]} ({row.strategy.tyreAgeLaps}L) · Pit→P
                    {row.strategy.predictedRejoinPosNormal ?? "?"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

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
          🏁 Timing, Trackmap &amp; Ghost
        </button>
        <button
          className={`sub-tab ${subTab === "telemetry" ? "active" : ""}`}
          onClick={() => setSubTab("telemetry")}
        >
          📈 Runden-Telemetrie &amp; Zoom
        </button>
        <button
          className={`sub-tab ${subTab === "strategy" ? "active" : ""}`}
          onClick={() => setSubTab("strategy")}
        >
          🧠 Strategie, Aufholjagd &amp; Wetter
        </button>
        <button
          className={`sub-tab ${subTab === "radio" ? "active" : ""}`}
          onClick={() => setSubTab("radio")}
        >
          📻 Boxenfunk (Team Radio)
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
                pitLossNormalSec={overview.pitLossNormalSec}
                pitLossVscSec={overview.pitLossVscSec}
                getMarker={getMarker}
                onSelectDriverA={setDriverA}
                onSelectDriverB={setDriverB}
              />
              <TimingTower
                rows={overview.timingRows}
                driverA={driverA}
                driverB={driverB}
                isQualifying={isQualifying}
                getMarker={getMarker}
                onToggleFavorite={toggleFavorite}
                onSetCustomColor={setCustomColor}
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
              compareDriverB={driverB}
              onSelectFocusDriver={setDriverA}
              onSelectCompareDriverB={setDriverB}
            />
          )}

          {subTab === "radio" && (
            <TeamRadioPanel
              sessionKey={overview.session.sessionKey}
              driverA={driverA}
              driverB={driverB}
              getMarker={getMarker}
            />
          )}
        </>
      ) : null}
    </div>
  );
}
