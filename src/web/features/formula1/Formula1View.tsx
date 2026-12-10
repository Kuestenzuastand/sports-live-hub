import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  F1SessionOverviewPayload,
  F1SessionSummary,
} from "../../../shared/formula1";
import { AppSheet } from "../../components/AppSheet";
import {
  IconBell,
  IconChevronDown,
  IconRefresh,
  IconX,
} from "../../components/Icons";
import type { LiveDataMode } from "../../components/LiveStatusBar";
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

export type F1Tab = "timing" | "telemetry" | "strategy" | "radio";

interface Props {
  activeTab: F1Tab;
  onChangeTab: (tab: F1Tab) => void;
  tvDelaySec: number;
  audioAlertsEnabled: boolean;
  tvMode: boolean;
}

export function Formula1View({
  activeTab,
  onChangeTab,
  tvDelaySec,
  audioAlertsEnabled,
  tvMode,
}: Props) {
  const [year, setYear] = useState<number>(2026);
  const [sessions, setSessions] = useState<F1SessionSummary[]>([]);
  const [sessionKey, setSessionKey] = useState<number>(11436);
  const [selectedLap, setSelectedLap] = useState<number | null>(null);
  const [sliderLap, setSliderLap] = useState<number | null>(null);
  const [rawOverview, setRawOverview] = useState<F1SessionOverviewPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const [driverA, setDriverA] = useState<number>(1);
  const [driverB, setDriverB] = useState<number>(4);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [activeAlert, setActiveAlert] = useState<AlertNotice | null>(null);

  const [sessionSheetOpen, setSessionSheetOpen] = useState<boolean>(false);
  const [sessionFilter, setSessionFilter] = useState<"all" | "race" | "quali">("all");
  const [expandedDriver, setExpandedDriver] = useState<number | null>(null);

  const { markers, getMarker, toggleFavorite, setCustomColor, clearAllMarkers } =
    useF1DriverMarkers();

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
    const id = window.setInterval(() => loadOverview(), f1PollSec * 1000);
    return () => window.clearInterval(id);
  }, [f1PollSec, loadOverview]);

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
            ? "Rote Flagge"
            : overview.trackStatus === "SC"
              ? "Safety Car"
              : "Virtual Safety Car",
        detail: `Runde ${overview.selectedLap} · Pit-Fenster prüfen`,
        createdAt: Date.now(),
      });
    }
    prevTrackStatusRef.current = overview.trackStatus;

    for (const row of overview.timingRows) {
      const mk = getMarker(row.driver.driverNumber);
      if (!mk?.isFavorite && !mk?.color) continue;
      const prevCount = prevPitsByMarkedRef.current.get(row.driver.driverNumber);
      if (prevCount !== undefined && row.pitCount > prevCount) {
        if (audioAlertsEnabled) playAlertTone("pit");
        setActiveAlert({
          id: `pit-${row.driver.driverNumber}-${row.pitCount}`,
          kind: "pit",
          title: `Boxenstopp · ${row.driver.acronym}`,
          detail: `Stopp #${row.pitCount} · ${row.strategy.currentCompound}`,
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

  const filteredSessions = useMemo(() => {
    if (sessionFilter === "race") {
      return sessions.filter((s) => s.sessionName.toLowerCase().includes("race") || s.sessionName.toLowerCase().includes("sprint"));
    }
    if (sessionFilter === "quali") {
      return sessions.filter((s) => s.sessionName.toLowerCase().includes("qualifying"));
    }
    return sessions;
  }, [sessions, sessionFilter]);

  const isQualifying = overview
    ? isQualifyingSession(overview.session.sessionName, overview.session.sessionType)
    : false;

  return (
    <div>
      {/* 1. MINIMALER 46px STAGE HEADER (Session klickbar für Sheet + Runden-Anzeige) */}
      <div className="stage-header">
        <button
          type="button"
          className="stage-event-btn"
          onClick={() => setSessionSheetOpen(true)}
          title="Grand Prix & Session wechseln"
        >
          <span className={`status-badge ${f1LiveMode}`}>
            {f1LiveMode !== "archive" && <span className="pulse-dot" />}
            {f1LiveMode === "live" ? "Live" : f1LiveMode === "standby" ? "Standby" : "Archiv"}
          </span>
          <div style={{ minWidth: 0 }}>
            <div className="stage-event-title">
              {overview ? `${overview.session.circuitShortName} · ${overview.session.sessionName}` : "Formel 1"}
            </div>
            <div className="stage-event-meta">
              {overview ? `${overview.session.countryName} · Saison ${overview.session.year}` : "OpenF1 Pit Wall"}
            </div>
          </div>
          <IconChevronDown size={15} style={{ color: "var(--muted)", flexShrink: 0 }} />
        </button>

        <div className="stage-actions">
          {overview && (
            <span className="pill muted num">
              R{sliderLap ?? overview.selectedLap}/{overview.totalLaps}
            </span>
          )}
          {tvDelaySec > 0 && f1LiveMode === "live" && (
            <span className="pill blue num">
              -{tvDelaySec}s {isHoldingForDelay ? "…" : `(${pendingSnapshots})`}
            </span>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={loadOverview}
            disabled={isFetching}
            aria-label="Aktualisieren"
          >
            <IconRefresh size={15} />
          </button>
        </div>
      </div>

      {activeAlert && (
        <div className="alert-toast">
          <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
            <IconBell size={14} style={{ color: "var(--sport-accent)" }} />
            <strong>{activeAlert.title}</strong>
            {activeAlert.detail && <span className="muted-text">{activeAlert.detail}</span>}
          </div>
          <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => setActiveAlert(null)}>
            <IconX size={13} />
          </button>
        </div>
      )}

      {/* Kompakte F1 Watchlist */}
      {pinnedMarkedRows.length > 0 && (
        <div className="watchlist-bar">
          {pinnedMarkedRows.map(({ row, marker }) => {
            const accent = marker?.color ?? "#f5b82e";
            return (
              <div
                key={row.driver.driverNumber}
                className="watch-chip"
                onClick={() => {
                  setDriverA(row.driver.driverNumber);
                  setExpandedDriver(row.driver.driverNumber);
                  onChangeTab("timing");
                }}
                style={{ borderLeft: `3px solid ${accent}` }}
              >
                <strong className="num" style={{ color: accent }}>P{row.position}</strong>
                <span>
                  {marker?.isFavorite && <span style={{ color: "#f5b82e", marginRight: 3 }}>★</span>}
                  <strong className="num">{row.driver.acronym}</strong>
                </span>
                {marker?.label && (
                  <span style={{ fontSize: "0.62rem", fontWeight: 700, padding: "1px 5px", borderRadius: 4, background: accent, color: "#06080d" }}>
                    {marker.label}
                  </span>
                )}
                <span className="num muted-text" style={{ fontSize: "0.72rem" }}>
                  {row.gapToLeaderText} · {row.strategy.currentCompound[0]}({row.strategy.tyreAgeLaps}L)
                </span>
              </div>
            );
          })}
          {!tvMode && Object.keys(markers).length > 0 && (
            <button
              type="button"
              className="btn"
              style={{ fontSize: "0.68rem", padding: "0.2rem 0.45rem" }}
              onClick={clearAllMarkers}
            >
              Marker löschen
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="err-banner" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}>
          <span>OpenF1 Hinweis: {error}</span>
          <button type="button" className="btn" onClick={() => setReloadNonce((n) => n + 1)}>
            Erneut laden
          </button>
        </div>
      )}

      {loading && !overview ? (
        <div className="panel muted-text">
          Lade F1-Session-Daten (Fahrer, Runden, Minisektoren, Stints, Wetter)…
        </div>
      ) : overview ? (
        <>
          {/* TAB 1: F1TV SPLIT COCKPIT (Trackmap + Scrubber & Timing Tower side-by-side!) */}
          {activeTab === "timing" && (
            <div className="split-f1-cockpit">
              {/* Trackmap Stage (auf Desktop rechts via order, auf Handy direkt ganz oben!) */}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", minWidth: 0 }}>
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
                  onSelectDriverA={(n) => {
                    setDriverA(n);
                    setExpandedDriver(n);
                  }}
                  onSelectDriverB={setDriverB}
                />

                {/* Sauberer Runden-Replay-Scrubber direkt unter der Trackmap */}
                <div
                  className="panel"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.75rem",
                    padding: "0.6rem 0.85rem",
                  }}
                >
                  <span className="kpi-label" style={{ whiteSpace: "nowrap" }}>Runden-Replay</span>
                  <input
                    type="range"
                    min={1}
                    max={overview.totalLaps}
                    value={sliderLap ?? overview.selectedLap}
                    onChange={(e) => setSliderLap(Number(e.target.value))}
                    style={{ flex: 1 }}
                  />
                  <strong className="num" style={{ fontSize: "0.84rem", minWidth: "60px", textAlign: "right" }}>
                    R{sliderLap ?? overview.selectedLap} / {overview.totalLaps}
                  </strong>
                </div>
              </div>

              {/* F1 Broadcast Timing Tower */}
              <TimingTower
                rows={overview.timingRows}
                driverA={driverA}
                driverB={driverB}
                isQualifying={isQualifying}
                expandedDriver={expandedDriver}
                onToggleExpand={(n) => setExpandedDriver((prev) => (prev === n ? null : n))}
                getMarker={getMarker}
                onToggleFavorite={toggleFavorite}
                onSetCustomColor={setCustomColor}
                onSelectDriverA={(n) => setDriverA(n)}
                onSelectDriverB={(n) => setDriverB(n)}
              />
            </div>
          )}

          {activeTab === "telemetry" && (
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

          {activeTab === "strategy" && (
            <StrategyPanel
              data={overview}
              focusDriverNumber={driverA}
              compareDriverB={driverB}
              onSelectFocusDriver={setDriverA}
              onSelectCompareDriverB={setDriverB}
            />
          )}

          {activeTab === "radio" && (
            <TeamRadioPanel
              sessionKey={overview.session.sessionKey}
              driverA={driverA}
              driverB={driverB}
              getMarker={getMarker}
            />
          )}
        </>
      ) : null}

      {/* =========================================================
          F1 SESSION- & SAISON-SHEET
         ========================================================= */}
      <AppSheet
        open={sessionSheetOpen}
        title="Grand Prix & Session"
        subtitle={`Saison ${year} · ${sessions.length} Sessions`}
        onClose={() => setSessionSheetOpen(false)}
      >
        <div>
          <div className="kpi-label" style={{ marginBottom: "0.35rem" }}>Saison</div>
          <div style={{ display: "flex", gap: "0.35rem" }}>
            {[2026, 2025, 2024].map((y) => (
              <button
                key={y}
                type="button"
                className={`btn ${year === y ? "primary" : ""}`}
                style={{ flex: 1, justifyContent: "center" }}
                onClick={() => setYear(y)}
              >
                {y}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", gap: "0.35rem" }}>
          {[
            { id: "all", label: "Alle" },
            { id: "race", label: "Rennen & Sprint" },
            { id: "quali", label: "Qualifying" },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`btn ${sessionFilter === f.id ? "active-live" : ""}`}
              style={{ flex: 1, justifyContent: "center", fontSize: "0.73rem" }}
              onClick={() => setSessionFilter(f.id as "all" | "race" | "quali")}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
          {filteredSessions.map((s) => (
            <button
              key={s.sessionKey}
              type="button"
              className={`sheet-list-item ${s.sessionKey === sessionKey ? "active" : ""}`}
              onClick={() => {
                setSessionKey(s.sessionKey);
                setSelectedLap(null);
                setSessionSheetOpen(false);
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.86rem" }}>
                  {s.countryName} · {s.circuitShortName}
                </div>
                <div className="muted-text num" style={{ fontSize: "0.72rem" }}>
                  {s.dateStart ? new Date(s.dateStart).toLocaleDateString("de-DE") : ""}
                </div>
              </div>
              <span className="pill muted">{s.sessionName}</span>
            </button>
          ))}
        </div>
      </AppSheet>
    </div>
  );
}
