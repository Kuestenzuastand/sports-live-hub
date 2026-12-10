import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SKI_JUMPING_HILLS,
  matchHillProfile,
} from "../../../shared/hills";
import type {
  SkiJumpingEventsPayload,
  SkiJumpingLivePayload,
} from "../../../shared/ski-jumping";
import {
  IconChevronRight,
  IconClock,
  IconFilter,
  IconMountain,
  IconSliders,
  IconTrophy,
  IconZap,
} from "../../components/Icons";
import { LiveStatusBar, type LiveDataMode } from "../../components/LiveStatusBar";
import { getSkiJumpingEvents, getSkiJumpingLive } from "../../lib/api";
import {
  playAlertTone,
  useTvDelayBuffer,
  type AlertNotice,
} from "../../lib/secondScreen";
import {
  computeFavoriteQueue,
  computeLiveWcProjection,
  computeTop30FinalCut,
  hillMeterValue,
} from "./analytics";
import { FourHillsKoPanel } from "./FourHillsKoPanel";
import { HillWindVisualizer } from "./HillWindVisualizer";
import { MarkerControls } from "./MarkerPopover";
import { useJumperMarkers } from "./markers";
import { SkiJumpingTacticsPanel } from "./SkiJumpingTacticsPanel";

interface Props {
  tvDelaySec: number;
  audioAlertsEnabled: boolean;
  tvMode: boolean;
}

function fmtNum(v: number | null, digits = 1, plus = false): string {
  if (v === null || !Number.isFinite(v)) return "—";
  const sign = plus && v > 0 ? "+" : "";
  return `${sign}${v.toFixed(digits)}`;
}

function formatCountdown(targetIso: string | null, nowMs: number): string {
  if (!targetIso) return "Zeit folgt";
  const diffSec = Math.floor((Date.parse(targetIso) - nowMs) / 1000);
  if (diffSec <= 0) return "Läuft";
  const d = Math.floor(diffSec / 86400);
  const h = Math.floor((diffSec % 86400) / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  if (d > 0) return `${d}T ${h}h ${m}m`;
  return `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

export function SkiJumpingView({ tvDelaySec, audioAlertsEnabled, tvMode }: Props) {
  const [eventsMeta, setEventsMeta] = useState<SkiJumpingEventsPayload | null>(null);
  const [codex, setCodex] = useState<string>("0017");
  const [rawData, setRawData] = useState<SkiJumpingLivePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [favNations, setFavNations] = useState<string[]>(["AUT", "GER"]);
  const [filterOnlyFavNations, setFilterOnlyFavNations] = useState<boolean>(false);
  const [subTab, setSubTab] = useState<"live" | "tactics" | "ko" | "gwc">("live");
  const [hillOverrideId, setHillOverrideId] = useState<string>("auto");
  const [compareBibA, setCompareBibA] = useState<number | null>(null);
  const [compareBibB, setCompareBibB] = useState<number | null>(null);
  const [gwcGender, setGwcGender] = useState<"m" | "l">("m");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeAlert, setActiveAlert] = useState<AlertNotice | null>(null);

  const { markers, getMarker, toggleFavorite, setCustomColor, clearAllMarkers } = useJumperMarkers();

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    getSkiJumpingEvents()
      .then((res) => {
        setEventsMeta(res);
        const livePreset = res.presets.find((p) => p.status === "live");
        if (livePreset) {
          setCodex(livePreset.codex);
        }
      })
      .catch(() => {});
  }, []);

  const selectedPreset = useMemo(
    () => eventsMeta?.presets.find((p) => p.codex === codex) ?? null,
    [eventsMeta, codex],
  );

  useEffect(() => {
    if (selectedPreset?.gender === "l") setGwcGender("l");
    else if (selectedPreset?.gender === "m") setGwcGender("m");
    else if (rawData?.eventTitle.toLowerCase().includes("women")) setGwcGender("l");
  }, [selectedPreset?.gender, rawData?.eventTitle]);

  const loadLive = useCallback(async () => {
    setIsFetching(true);
    setError(null);
    try {
      const payload = await getSkiJumpingLive(codex);
      setRawData(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
      setIsFetching(false);
    }
  }, [codex]);

  useEffect(() => {
    setLoading(true);
    loadLive();
  }, [loadLive]);

  const liveMode: LiveDataMode = useMemo(() => {
    if (rawData?.isLiveActive) return "live";
    if (selectedPreset?.status === "upcoming") return "standby";
    if (rawData && rawData.standings.length === 0) return "standby";
    return "archive";
  }, [rawData, selectedPreset]);

  const pollIntervalSec = liveMode === "live" ? 3 : liveMode === "standby" ? 15 : null;

  useEffect(() => {
    if (!pollIntervalSec) return;
    const id = window.setInterval(() => {
      loadLive();
    }, pollIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [pollIntervalSec, loadLive]);

  const {
    displayedData: data,
    pendingSnapshots,
    isHoldingForDelay,
  } = useTvDelayBuffer(rawData, tvDelaySec, liveMode === "live", `sj-${codex}`);

  const favoriteQueue = useMemo(() => {
    if (!data) return [];
    return computeFavoriteQueue(data, (name) => {
      const mk = getMarker(name);
      return Boolean(mk?.isFavorite || mk?.color);
    });
  }, [data, getMarker]);

  const alertedFavKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    alertedFavKeysRef.current.clear();
  }, [codex]);

  useEffect(() => {
    if (!data?.isLiveActive) return;
    const soon = favoriteQueue.find((f) => f.jumpersAhead <= 2);
    if (!soon) return;
    const key = `${codex}-${soon.bib}-${soon.jumpersAhead === 0 ? "now" : "soon"}`;
    if (alertedFavKeysRef.current.has(key)) return;
    alertedFavKeysRef.current.add(key);
    if (audioAlertsEnabled) playAlertTone("favorite");
    setActiveAlert({
      id: key,
      kind: "favorite",
      title:
        soon.jumpersAhead === 0
          ? `${soon.name} (${soon.nation}) ist am Balken`
          : `${soon.name} (${soon.nation}) in ${soon.jumpersAhead} Springer${soon.jumpersAhead === 1 ? "" : "n"}`,
      detail: `Bib #${soon.bib}`,
      createdAt: Date.now(),
    });
  }, [data?.isLiveActive, favoriteQueue, codex, audioAlertsEnabled]);

  const top30Cut = useMemo(
    () =>
      computeTop30FinalCut(
        data?.standings ?? [],
        (data?.standings.length ?? 0) + (data?.nextJumpers.length ?? 0),
        Boolean(data?.isLiveActive),
      ),
    [data],
  );

  const availableNations = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of data?.standings ?? []) {
      if (!r.nation) continue;
      counts.set(r.nation, (counts.get(r.nation) ?? 0) + 1);
    }
    const sorted = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([nat]) => nat);
    return sorted.length > 0 ? sorted.slice(0, 9) : ["AUT", "GER", "SLO", "NOR", "JPN", "POL"];
  }, [data?.standings]);

  const displayedStandings = useMemo(() => {
    const list = data?.standings ?? [];
    if (!filterOnlyFavNations || favNations.length === 0) return list;
    return list.filter((r) => favNations.includes(r.nation));
  }, [data?.standings, filterOnlyFavNations, favNations]);

  const activeHill = useMemo(() => {
    if (hillOverrideId !== "auto") {
      const found = SKI_JUMPING_HILLS.find((h) => h.id === hillOverrideId);
      if (found) return found;
    }
    return matchHillProfile(
      data?.eventPlace ?? selectedPreset?.place ?? "",
      data?.hillSize ?? selectedPreset?.hillSize,
      data?.kPoint ?? selectedPreset?.kPoint,
    );
  }, [hillOverrideId, data?.eventPlace, data?.hillSize, data?.kPoint, selectedPreset]);

  const pinnedMarkedRows = useMemo(() => {
    if (!data) return [];
    return data.standings
      .map((row) => ({ row, marker: getMarker(row.name) }))
      .filter((x) => Boolean(x.marker?.isFavorite || x.marker?.color));
  }, [data, getMarker]);

  const totalMarkedCount = Object.keys(markers).length;

  const gwcProjection = useMemo(() => {
    const baseList =
      gwcGender === "l" ? eventsMeta?.overallWc.women ?? [] : eventsMeta?.overallWc.men ?? [];
    const raceRows = data?.standings ?? [];
    const eventMatchesGender =
      (gwcGender === "l" && (selectedPreset?.gender === "l" || data?.eventTitle.toLowerCase().includes("women"))) ||
      (gwcGender === "m" && selectedPreset?.gender !== "l" && !data?.eventTitle.toLowerCase().includes("women"));

    const addLivePoints = Boolean(data?.isLiveActive && eventMatchesGender);
    return {
      addLivePoints,
      rows: computeLiveWcProjection(baseList, eventMatchesGender ? raceRows : [], addLivePoints),
    };
  }, [gwcGender, eventsMeta, data, selectedPreset]);

  const toggleNation = (nat: string) => {
    setFavNations((prev) =>
      prev.includes(nat) ? prev.filter((n) => n !== nat) : [...prev, nat],
    );
  };

  const nextEv = eventsMeta?.nextUpcoming ?? null;
  const meterVal = hillMeterValue(activeHill.hillSize);

  return (
    <div>
      {/* 1. Kompakte Broadcast-Leiste: Status + Event-Auswahl + Nächstes-Springen-Chip + Schanze */}
      <LiveStatusBar
        mode={liveMode}
        isFetching={isFetching}
        lastUpdatedIso={data?.fetchedAt ?? null}
        pollIntervalSec={pollIntervalSec}
        tvDelaySec={tvDelaySec}
        pendingSnapshots={pendingSnapshots}
        isHoldingForDelay={isHoldingForDelay}
        onRefresh={loadLive}
        activeAlert={activeAlert}
        onDismissAlert={() => setActiveAlert(null)}
        controls={
          <>
            <select
              value={codex}
              onChange={(e) => {
                setCodex(e.target.value);
                setHillOverrideId("auto");
              }}
              aria-label="Wettkampf auswählen"
              style={{ maxWidth: "320px" }}
            >
              {(eventsMeta?.presets ?? [
                { codex: "0017", label: "Wisla – Damen Einzel HS134", status: "finished" },
                { codex: "0010", label: "Titisee-Neustadt – Herren Einzel", status: "upcoming" },
              ]).map((p) => (
                <option key={p.codex} value={p.codex}>
                  {p.status === "live" ? "LIVE · " : p.status === "upcoming" ? "Anstehend · " : ""}
                  {p.label}
                </option>
              ))}
            </select>

            {nextEv && (
              <button
                type="button"
                className="countdown-chip"
                onClick={() => {
                  if (nextEv.codex) {
                    setCodex(nextEv.codex);
                    setHillOverrideId("auto");
                  }
                }}
                title={`${nextEv.place} (${nextEv.country}) – ${nextEv.discipline}`}
              >
                <IconClock size={12} style={{ color: "var(--sport-accent)" }} />
                <span>
                  Nächstes: <strong style={{ color: "var(--text)" }}>{nextEv.place}</strong>
                </span>
                <span className="num" style={{ color: "var(--sport-accent)", fontWeight: 700 }}>
                  {formatCountdown(nextEv.startUtc, nowMs)}
                </span>
                {nextEv.codex && nextEv.codex !== codex && <IconChevronRight size={12} />}
              </button>
            )}
          </>
        }
        rightControls={
          <select
            value={hillOverrideId}
            onChange={(e) => setHillOverrideId(e.target.value)}
            aria-label="Schanzenprofil"
            style={{ maxWidth: "210px" }}
          >
            <option value="auto">Schanze: {activeHill.place} (Auto)</option>
            {SKI_JUMPING_HILLS.map((h) => (
              <option key={h.id} value={h.id}>
                {h.place} · HS{h.hillSize}
              </option>
            ))}
          </select>
        }
      />

      {/* 2. Schlanke Watchlist-Leiste (nur sichtbar wenn Springer markiert sind) */}
      {(pinnedMarkedRows.length > 0 || favoriteQueue.length > 0) && (
        <div className="watchlist-strip">
          <span className="watchlist-label">Watchlist</span>

          {favoriteQueue.map((fq) => (
            <span
              key={`fq-${fq.bib}-${fq.name}`}
              className={`pill ${fq.jumpersAhead === 0 ? "green" : fq.jumpersAhead <= 2 ? "yellow" : "blue"}`}
            >
              {fq.jumpersAhead === 0
                ? `Am Balken · ${fq.name}`
                : fq.jumpersAhead === 1
                  ? `Nächster · ${fq.name}`
                  : `${fq.name} in ${fq.jumpersAhead} (~${fq.estMinutes}m)`}
            </span>
          ))}

          {pinnedMarkedRows.map(({ row, marker }) => {
            const accent = marker?.color ?? "#f5b82e";
            return (
              <div
                key={row.bib}
                className="watch-chip"
                style={{ borderLeft: `3px solid ${accent}` }}
              >
                <strong className="num" style={{ color: accent }}>
                  P{row.rank ?? "—"}
                </strong>
                <span>
                  {marker?.isFavorite && <span style={{ color: "#f5b82e", marginRight: "3px" }}>★</span>}
                  <strong>{row.name}</strong>
                </span>
                {marker?.label && (
                  <span
                    style={{
                      fontSize: "0.65rem",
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
                <span className="num muted-text" style={{ fontSize: "0.73rem" }}>
                  {row.r2Dist ?? row.r1Dist ?? "—"}m · {row.totalPts?.toFixed(1) ?? "—"}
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
              title={`Alle ${totalMarkedCount} gespeicherten Marker löschen`}
            >
              Reset
            </button>
          )}
        </div>
      )}

      {/* 3. Unterstrichene Broadcast-Navigation */}
      <div className="sub-tabs">
        <button
          type="button"
          className={`sub-tab ${subTab === "live" ? "active" : ""}`}
          onClick={() => setSubTab("live")}
        >
          <IconMountain size={14} /> Schanze &amp; Live
        </button>
        <button
          type="button"
          className={`sub-tab ${subTab === "tactics" ? "active" : ""}`}
          onClick={() => setSubTab("tactics")}
        >
          <IconSliders size={14} /> Taktik &amp; Vergleich
        </button>
        <button
          type="button"
          className={`sub-tab ${subTab === "ko" ? "active" : ""}`}
          onClick={() => setSubTab("ko")}
        >
          <IconZap size={14} /> K.O. &amp; Tournee
        </button>
        <button
          type="button"
          className={`sub-tab ${subTab === "gwc" ? "active" : ""}`}
          onClick={() => setSubTab("gwc")}
        >
          <IconTrophy size={14} /> Gesamtweltcup
        </button>
      </div>

      {error && <div className="err-banner">FIS Live Hinweis: {error}</div>}

      {subTab === "gwc" ? (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <IconTrophy size={16} />
                {gwcProjection.addLivePoints
                  ? "Virtuelles Gelbes Trikot (Live-Hochrechnung)"
                  : "Gesamtweltcup – Top 10"}
              </h3>
              <div className="muted-text" style={{ fontSize: "0.75rem", marginTop: "0.15rem" }}>
                {gwcProjection.addLivePoints
                  ? "Rechnet laufende Live-Weltcuppunkte direkt auf den FIS-Stand auf"
                  : "Offizieller FIS-Gesamtweltcup · schaltet im Live-Weltcup automatisch auf Hochrechnung"}
              </div>
            </div>
            <div style={{ display: "flex", gap: "0.35rem" }}>
              <button
                type="button"
                className={`btn ${gwcGender === "m" ? "primary" : ""}`}
                onClick={() => setGwcGender("m")}
              >
                Herren
              </button>
              <button
                type="button"
                className={`btn ${gwcGender === "l" ? "primary" : ""}`}
                onClick={() => setGwcGender("l")}
              >
                Damen
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="center">Marker</th>
                  <th className="right">Rang</th>
                  <th className="center">Trend</th>
                  <th>Athlet / Athletin</th>
                  <th>NSA</th>
                  <th className="right">Basis</th>
                  <th className="right">Event-Pkt</th>
                  <th className="right">Gesamt</th>
                  <th className="right">Auf Gelb</th>
                </tr>
              </thead>
              <tbody>
                {gwcProjection.rows.map((row) => {
                  const mk = getMarker(row.name);
                  const borderLeft = mk?.color
                    ? `3px solid ${mk.color}`
                    : mk?.isFavorite
                      ? "3px solid #f5b82e"
                      : row.projectedRank === 1
                        ? "3px solid #f5b82e"
                        : undefined;
                  return (
                    <tr
                      key={row.name}
                      style={{
                        borderLeft,
                        background: mk?.color
                          ? `${mk.color}16`
                          : mk?.isFavorite
                            ? "rgba(245,184,46,0.08)"
                            : undefined,
                      }}
                    >
                      <td className="center">
                        <MarkerControls
                          name={row.name}
                          marker={mk}
                          onToggleFavorite={toggleFavorite}
                          onSetCustomColor={setCustomColor}
                        />
                      </td>
                      <td className="right num">
                        <strong>{row.projectedRank}</strong>
                      </td>
                      <td className="center num">
                        {row.rankDelta === null || row.rankDelta === 0 ? (
                          <span className="muted-text">—</span>
                        ) : row.rankDelta > 0 ? (
                          <span style={{ color: "var(--green)", fontWeight: 700 }}>+{row.rankDelta}</span>
                        ) : (
                          <span style={{ color: "var(--red)", fontWeight: 700 }}>{row.rankDelta}</span>
                        )}
                      </td>
                      <td>
                        <strong>{row.name}</strong>
                        {row.projectedRank === 1 && (
                          <span className="pill yellow" style={{ marginLeft: "7px", padding: "0.04rem 0.36rem", fontSize: "0.62rem" }}>
                            Gelbes Trikot
                          </span>
                        )}
                        {mk?.label && (
                          <span
                            style={{
                              marginLeft: "6px",
                              fontSize: "0.65rem",
                              fontWeight: 700,
                              padding: "0.04rem 0.36rem",
                              borderRadius: "4px",
                              background: mk.color ?? "#f5b82e",
                              color: "#06090f",
                            }}
                          >
                            {mk.label}
                          </span>
                        )}
                      </td>
                      <td className="num muted-text">{row.nation}</td>
                      <td className="right num muted-text">{row.basePoints}</td>
                      <td className="right num" style={{ color: row.liveRacePoints > 0 ? "var(--green)" : "var(--muted)" }}>
                        {row.liveRacePoints > 0 ? `+${row.liveRacePoints}` : "—"}
                      </td>
                      <td className="right num">
                        <strong>{row.projectedPoints}</strong>
                      </td>
                      <td className="right num muted-text">
                        {row.gapToYellow === 0 ? "Führt" : `-${row.gapToYellow}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : loading && !data ? (
        <div className="panel muted-text">Lade FIS-Live-Daten…</div>
      ) : data ? (
        <>
          {subTab === "tactics" && (
            <SkiJumpingTacticsPanel
              hill={activeHill}
              rows={data.standings}
              baseToBeatM={data.currentJumper?.toBeatMeters ?? activeHill.kPoint + 6}
              currentGate={data.currentJumper?.gate ?? data.standings[0]?.gate ?? null}
              compareBibA={compareBibA}
              compareBibB={compareBibB}
              selectedNations={favNations}
              onToggleNation={toggleNation}
              onSelectCompareA={setCompareBibA}
              onSelectCompareB={setCompareBibB}
            />
          )}

          {subTab === "ko" && (
            <FourHillsKoPanel
              hill={activeHill}
              rows={data.standings}
              getMarker={getMarker}
            />
          )}

          {subTab === "live" && (
            <>
              <div className="grid-sj-top">
                <HillWindVisualizer data={data} hill={activeHill} />

                <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
                  {/* Aktueller Springer + Startampel */}
                  <div className="panel">
                    <div className="panel-header">
                      <h3 className="panel-title">
                        {data.isLiveActive ? "Aktuell am Balken" : "Führende(r)"}
                      </h3>
                      <div className="traffic-light" title="Startfreigabe-Ampel">
                        <span className={`lamp red ${data.currentJumper?.light === "red" ? "on" : ""}`} />
                        <span className={`lamp yellow ${data.currentJumper?.light === "yellow" ? "on" : ""}`} />
                        <span className={`lamp green ${data.currentJumper?.light === "green" ? "on" : ""}`} />
                      </div>
                    </div>

                    {data.currentJumper ? (
                      <>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "0.75rem",
                            marginBottom: "0.75rem",
                          }}
                        >
                          <div>
                            <div
                              style={{
                                fontFamily: "var(--font-display)",
                                fontSize: "1.55rem",
                                fontWeight: 800,
                                letterSpacing: "0.015em",
                                lineHeight: 1.05,
                              }}
                            >
                              {data.currentJumper.name}
                            </div>
                            <div className="muted-text num" style={{ fontSize: "0.77rem", marginTop: "0.2rem" }}>
                              Bib #{data.currentJumper.bib ?? "—"} ·{" "}
                              <strong style={{ color: "var(--text-secondary)" }}>
                                {data.currentJumper.nation || "—"}
                              </strong>
                              {data.currentJumper.currentRank ? ` · P${data.currentJumper.currentRank}` : ""}
                            </div>
                          </div>
                          <span
                            className={`pill ${
                              data.currentJumper.light === "green"
                                ? "green"
                                : data.currentJumper.light === "red"
                                  ? "red"
                                  : data.currentJumper.light === "yellow"
                                    ? "yellow"
                                    : "muted"
                            }`}
                          >
                            {data.currentJumper.light === "green"
                              ? "Start frei"
                              : data.currentJumper.light === "red"
                                ? "Windpause"
                                : data.currentJumper.light === "yellow"
                                  ? "Bereit"
                                  : "Beendet"}
                          </span>
                        </div>

                        <div className="kpi-strip">
                          <div className="kpi-box">
                            <div className="kpi-label">{data.isLiveActive ? "To Beat" : "Weite"}</div>
                            <div className="kpi-val" style={{ color: "var(--green)" }}>
                              {data.currentJumper.toBeatMeters !== null
                                ? `${data.currentJumper.toBeatMeters.toFixed(1)} m`
                                : "—"}
                            </div>
                          </div>
                          <div className="kpi-box">
                            <div className="kpi-label">Gate</div>
                            <div className="kpi-val">{data.currentJumper.gate ?? "—"}</div>
                          </div>
                          <div className="kpi-box">
                            <div className="kpi-label">Wind-Comp</div>
                            <div
                              className="kpi-val"
                              style={{
                                color:
                                  (data.currentJumper.windComp ?? 0) >= 0 ? "#ff7a73" : "var(--green)",
                              }}
                            >
                              {fmtNum(data.currentJumper.windComp, 1, true)}
                            </div>
                          </div>
                          <div className="kpi-box">
                            <div className="kpi-label">Anlauf</div>
                            <div className="kpi-val">
                              {data.currentJumper.speedKmh !== null
                                ? `${data.currentJumper.speedKmh.toFixed(1)}`
                                : "—"}
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="muted-text" style={{ fontSize: "0.82rem", lineHeight: 1.45 }}>
                        Wettkampf noch nicht gestartet – Startliste, Gate, Ampel und Wind erscheinen automatisch zum Startsignal.
                      </div>
                    )}
                  </div>

                  {/* Startreihenfolge */}
                  <div className="panel" style={{ flex: 1 }}>
                    <div className="panel-header">
                      <h3 className="panel-title">Startreihenfolge</h3>
                      {data.nextJumpers.length > 0 && (
                        <span className="pill muted num">{data.nextJumpers.length} ausstehend</span>
                      )}
                    </div>
                    {data.nextJumpers.length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.38rem" }}>
                        {data.nextJumpers.slice(0, 5).map((nj, i) => {
                          const mk = getMarker(nj.name);
                          const accent = mk?.color ?? (mk?.isFavorite ? "#f5b82e" : undefined);
                          return (
                            <div
                              key={`${nj.bib}-${i}`}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                padding: "0.42rem 0.65rem",
                                background: accent ? `${accent}14` : "var(--bg-elev)",
                                border: `1px solid ${accent ? `${accent}66` : "var(--border)"}`,
                                borderLeft: accent ? `3px solid ${accent}` : undefined,
                                borderRadius: "7px",
                                fontSize: "0.82rem",
                              }}
                            >
                              <span>
                                {mk?.isFavorite && <span style={{ color: "#f5b82e", marginRight: "4px" }}>★</span>}
                                <span className="num muted-text" style={{ marginRight: "0.45rem", fontSize: "0.74rem" }}>
                                  #{nj.bib}
                                </span>
                                <strong>{nj.name}</strong>
                              </span>
                              <span className="num muted-text" style={{ fontSize: "0.74rem" }}>
                                {nj.nation}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="muted-text" style={{ fontSize: "0.8rem" }}>
                        {liveMode === "standby"
                          ? "Wartet auf offizielle FIS-Startliste."
                          : "Durchgang abgeschlossen."}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Rangliste */}
              <div className="panel">
                <div className="panel-header">
                  <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                    <h3 className="panel-title">
                      Rangliste
                      <span className="pill muted num">
                        {displayedStandings.length}
                        {filterOnlyFavNations ? ` / ${data.standings.length}` : ""}
                      </span>
                    </h3>
                    {top30Cut.active && (
                      <span className="pill green">
                        Top-30 Cut{top30Cut.cutPoints !== null ? ` · ${top30Cut.cutPoints.toFixed(1)} Pkt` : ""}
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "0.3rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`btn ${filterOnlyFavNations ? "primary" : ""}`}
                      style={{ padding: "0.22rem 0.52rem", fontSize: "0.72rem" }}
                      onClick={() => setFilterOnlyFavNations((v) => !v)}
                      title="Zwischen Hervorheben und Filtern umschalten"
                    >
                      <IconFilter size={12} />
                      {filterOnlyFavNations ? "Filter aktiv" : "Markieren"}
                    </button>
                    {availableNations.map((nat) => (
                      <button
                        key={nat}
                        type="button"
                        className={`btn ${favNations.includes(nat) ? "active-live" : ""}`}
                        style={{ padding: "0.2rem 0.45rem", fontSize: "0.72rem" }}
                        onClick={() => toggleNation(nat)}
                      >
                        {nat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="table-wrap" style={{ maxHeight: "540px" }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="center">Marker</th>
                        <th className="center">A/B</th>
                        <th className="right">Rk</th>
                        <th className="right">Bib</th>
                        <th>Athlet</th>
                        <th>NSA</th>
                        <th className="right">DG 1</th>
                        <th className="right">DG 2</th>
                        <th className="right">km/h</th>
                        <th className="right">Wind</th>
                        <th className="right">W-Comp</th>
                        <th className="right">Gate</th>
                        <th className="right">Noten</th>
                        <th className="right">Gesamt</th>
                        <th className="right">Diff (m)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedStandings.map((r) => {
                        const mk = getMarker(r.name);
                        const isFavNat = favNations.includes(r.nation);
                        const isA = r.bib === compareBibA;
                        const isB = r.bib === compareBibB;
                        const isLockedQ = top30Cut.active && top30Cut.lockedBibs.has(r.bib);
                        const isCutLineRow = top30Cut.active && r.rank === 30;
                        const windCol =
                          r.windMs === null
                            ? "var(--muted)"
                            : r.windMs > 0.1
                              ? "var(--green)"
                              : r.windMs < -0.1
                                ? "#ff7a73"
                                : "var(--muted)";
                        const rowBg = mk?.color
                          ? `${mk.color}18`
                          : mk?.isFavorite
                            ? "rgba(245, 184, 46, 0.09)"
                            : isFavNat
                              ? "rgba(0, 212, 255, 0.06)"
                              : undefined;
                        const borderLeft = mk?.color
                          ? `3px solid ${mk.color}`
                          : mk?.isFavorite
                            ? "3px solid #f5b82e"
                            : undefined;
                        const diffM = r.diff !== null ? r.diff / meterVal : null;

                        return (
                          <tr
                            key={`${r.bib}-${r.name}`}
                            className={isCutLineRow ? "cut-line-row" : undefined}
                            style={{ background: rowBg, borderLeft }}
                          >
                            <td className="center">
                              <MarkerControls
                                name={r.name}
                                marker={mk}
                                onToggleFavorite={toggleFavorite}
                                onSetCustomColor={setCustomColor}
                              />
                            </td>
                            <td className="center">
                              <div style={{ display: "inline-flex", gap: "2px" }}>
                                <button
                                  type="button"
                                  className="btn"
                                  style={{
                                    padding: "0.08rem 0.3rem",
                                    fontSize: "0.68rem",
                                    background: isA ? "#00d4ff" : undefined,
                                    color: isA ? "#06090f" : undefined,
                                    borderColor: isA ? "#00d4ff" : undefined,
                                  }}
                                  onClick={() => {
                                    setCompareBibA(r.bib);
                                    if (compareBibB !== null) setSubTab("tactics");
                                  }}
                                >
                                  A
                                </button>
                                <button
                                  type="button"
                                  className="btn"
                                  style={{
                                    padding: "0.08rem 0.3rem",
                                    fontSize: "0.68rem",
                                    background: isB ? "#ff8a3d" : undefined,
                                    color: isB ? "#06090f" : undefined,
                                    borderColor: isB ? "#ff8a3d" : undefined,
                                  }}
                                  onClick={() => {
                                    setCompareBibB(r.bib);
                                    if (compareBibA !== null) setSubTab("tactics");
                                  }}
                                >
                                  B
                                </button>
                              </div>
                            </td>
                            <td className="right num">
                              <strong>{r.rank ?? "—"}</strong>
                              {isLockedQ && (
                                <span
                                  className="pill green"
                                  style={{ marginLeft: "4px", padding: "0 0.25rem", fontSize: "0.6rem" }}
                                  title="Sicher im Finale (Top 30)"
                                >
                                  Q
                                </span>
                              )}
                            </td>
                            <td className="right num muted-text">{r.bib}</td>
                            <td>
                              <strong>{r.name}</strong>
                              {mk?.label && (
                                <span
                                  style={{
                                    marginLeft: "6px",
                                    fontSize: "0.64rem",
                                    fontWeight: 700,
                                    padding: "0.04rem 0.34rem",
                                    borderRadius: "4px",
                                    background: mk.color ?? "#f5b82e",
                                    color: "#06090f",
                                  }}
                                >
                                  {mk.label}
                                </span>
                              )}
                            </td>
                            <td className="num muted-text">{r.nation}</td>
                            <td className="right num">{fmtNum(r.r1Dist, 1)}</td>
                            <td className="right num">{fmtNum(r.r2Dist, 1)}</td>
                            <td className="right num">{fmtNum(r.speedKmh, 1)}</td>
                            <td className="right num" style={{ color: windCol }}>
                              {fmtNum(r.windMs, 2, true)}
                            </td>
                            <td className="right num muted-text">{fmtNum(r.windComp, 1, true)}</td>
                            <td className="right num muted-text">{r.gate ?? "—"}</td>
                            <td className="right num">{fmtNum(r.judgePts, 1)}</td>
                            <td className="right num">
                              <strong>{fmtNum(r.totalPts, 1)}</strong>
                            </td>
                            <td className="right num muted-text">
                              {diffM !== null ? `${diffM.toFixed(1)} m` : "—"}
                            </td>
                          </tr>
                        );
                      })}
                      {displayedStandings.length === 0 && (
                        <tr>
                          <td colSpan={15} className="center muted-text" style={{ padding: "1.4rem" }}>
                            {data.standings.length > 0 && filterOnlyFavNations
                              ? "Keine Athleten für die gewählten Nationen."
                              : "Noch keine Sprungdaten – prüft automatisch alle 15 Sekunden auf den Start."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
