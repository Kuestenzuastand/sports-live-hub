import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  F1SessionOverviewPayload,
  F1SessionSummary,
} from "../../../shared/formula1";
import {
  IconActivity,
  IconMap,
  IconRadio,
  IconSliders,
} from "../../components/Icons";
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
  audioAlertsEnabled: boolean;
  tvMode: boolean;
}

export function Formula1View({ tvDelaySec, audioAlertsEnabled, tvMode }: Props) {
  const [year, setYear] = useState<number>(2026);
  const [sessions, setSessions] = useState<F1SessionSummary[]>([]);
  const [sessionKey, setSessionKey] = useState<number>(11436);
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
    const id = window.setInterval(() => {
      loadOverview();
    }, f1PollSec * 1000);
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
              ? "Safety Car ausgelöst"
              : "Virtual Safety Car (VSC)",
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

  const isQualifying = overview
    ? isQualifyingSession(overview.session.sessionName, overview.session.sessionType)
    : false;

  return (
    <div>
      {/* 1. Kompakte Motorsport-Leiste: Status + Jahr/Session + Runden-Scrubber */}
      <LiveStatusBar
        mode={f1LiveMode}
        isFetching={isFetching}
        lastUpdatedIso={overview?.fetchedAt ?? null}
        pollIntervalSec={f1PollSec}
        tvDelaySec={tvDelaySec}
        pendingSnapshots={pendingSnapshots}
        isHoldingForDelay={isHoldingForDelay}
        onRefresh={loadOverview}
        activeAlert={activeAlert}
        onDismissAlert={() => setActiveAlert(null)}
        controls={
          <>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              aria-label="Saison"
              style={{ width: "84px" }}
            >
              <option value={2026}>2026</option>
              <option value={2025}>2025</option>
              <option value={2024}>2024</option>
            </select>

            <select
              value={sessionKey}
              onChange={(e) => {
                setSessionKey(Number(e.target.value));
                setSelectedLap(null);
              }}
              aria-label="F1 Session"
              style={{ maxWidth: "310px" }}
            >
              {sessions.length === 0 && (
                <option value={11436}>Abu Dhabi · Race</option>
              )}
              {sessions.map((s) => (
                <option key={s.sessionKey} value={s.sessionKey}>
                  {s.countryName} ({s.circuitShortName}) · {s.sessionName}
                </option>
              ))}
            </select>
          </>
        }
        rightControls={
          overview ? (
            <div className="lap-scrubber">
              <span className="num" style={{ fontSize: "0.78rem", fontWeight: 700, whiteSpace: "nowrap" }}>
                R{sliderLap ?? overview.selectedLap}/{overview.totalLaps}
              </span>
              <input
                type="range"
                min={1}
                max={overview.totalLaps}
                value={sliderLap ?? overview.selectedLap}
                onChange={(e) => setSliderLap(Number(e.target.value))}
                style={{ width: "130px" }}
                aria-label="Runde auswählen"
              />
            </div>
          ) : null
        }
      />

      {/* 2. Schlanke F1 Watchlist */}
      {pinnedMarkedRows.length > 0 && (
        <div className="watchlist-strip">
          <span className="watchlist-label">Watchlist</span>
          {pinnedMarkedRows.map(({ row, marker }) => {
            const accent = marker?.color ?? "#f5b82e";
            return (
              <div
                key={row.driver.driverNumber}
                className="watch-chip"
                onClick={() => setDriverA(row.driver.driverNumber)}
                title="Klick: Als Fahrer A fokussieren"
                style={{ cursor: "pointer", borderLeft: `3px solid ${accent}` }}
              >
                <strong className="num" style={{ color: accent }}>
                  P{row.position}
                </strong>
                <span>
                  {marker?.isFavorite && <span style={{ color: "#f5b82e", marginRight: "3px" }}>★</span>}
                  <strong className="num">{row.driver.acronym}</strong>
                </span>
                {marker?.label && (
                  <span
                    style={{
                      fontSize: "0.64rem",
                      fontWeight: 700,
                      padding: "0.04rem 0.34rem",
                      borderRadius: "4px",
                      background: accent,
                      color: "#06090f",
                    }}
                  >
                    {marker.label}
                  </span>
                )}
                <span className="num muted-text" style={{ fontSize: "0.72rem" }}>
                  {row.gapToLeaderText} · {row.strategy.currentCompound[0]}({row.strategy.tyreAgeLaps}L) · Pit→P
                  {row.strategy.predictedRejoinPosNormal ?? "?"}
                </span>
              </div>
            );
          })}
          {!tvMode && (
            <button
              type="button"
              className="btn"
              style={{ marginLeft: "auto", fontSize: "0.7rem", padding: "0.18rem 0.48rem" }}
              onClick={clearAllMarkers}
              title={`Alle ${Object.keys(markers).length} F1-Marker löschen`}
            >
              Reset
            </button>
          )}
        </div>
      )}

      {/* 3. Unterstrichene Broadcast-Tabs */}
      <div className="sub-tabs">
        <button
          type="button"
          className={`sub-tab ${subTab === "timing" ? "active" : ""}`}
          onClick={() => setSubTab("timing")}
        >
          <IconMap size={14} /> Track &amp; Timing
        </button>
        <button
          type="button"
          className={`sub-tab ${subTab === "telemetry" ? "active" : ""}`}
          onClick={() => setSubTab("telemetry")}
        >
          <IconActivity size={14} /> Telemetrie
        </button>
        <button
          type="button"
          className={`sub-tab ${subTab === "strategy" ? "active" : ""}`}
          onClick={() => setSubTab("strategy")}
        >
          <IconSliders size={14} /> Strategie &amp; Gaps
        </button>
        <button
          type="button"
          className={`sub-tab ${subTab === "radio" ? "active" : ""}`}
          onClick={() => setSubTab("radio")}
        >
          <IconRadio size={14} /> Boxenfunk
        </button>
      </div>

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
          {subTab === "timing" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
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
