import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SKI_JUMPING_HILLS,
  matchHillProfile,
} from "../../../shared/hills";
import type {
  SkiJumpingEventsPayload,
  SkiJumpingLivePayload,
} from "../../../shared/ski-jumping";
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
import { InrunWindTrendChart } from "./InrunWindTrendChart";
import { MarkerControls } from "./MarkerPopover";
import { useJumperMarkers } from "./markers";
import { SkiJumpingTacticsPanel } from "./SkiJumpingTacticsPanel";

interface Props {
  tvDelaySec: number;
  onChangeTvDelaySec: (sec: number) => void;
  audioAlertsEnabled: boolean;
  onToggleAudioAlerts: () => void;
  tvMode: boolean;
}

function fmtNum(v: number | null, digits = 1, plus = false): string {
  if (v === null || !Number.isFinite(v)) return "—";
  const sign = plus && v > 0 ? "+" : "";
  return `${sign}${v.toFixed(digits)}`;
}

function formatCountdown(targetIso: string | null, nowMs: number): string {
  if (!targetIso) return "Uhrzeit folgt";
  const diffSec = Math.floor((Date.parse(targetIso) - nowMs) / 1000);
  if (diffSec <= 0) return "Startet jetzt / Läuft";
  const d = Math.floor(diffSec / 86400);
  const h = Math.floor((diffSec % 86400) / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  if (d > 0) return `${d}T ${h}Std ${m}Min`;
  return `${h}Std ${String(m).padStart(2, "0")}Min ${String(s).padStart(2, "0")}s`;
}

export function SkiJumpingView({
  tvDelaySec,
  onChangeTvDelaySec,
  audioAlertsEnabled,
  onToggleAudioAlerts,
  tvMode,
}: Props) {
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

  // Sekündlicher Tick für den Live-Countdown zum nächsten Springen
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Event-Liste & Gesamtweltcup aus Kalender-Repo laden – laufendes LIVE-Springen automatisch wählen!
  useEffect(() => {
    getSkiJumpingEvents()
      .then((res) => {
        setEventsMeta(res);
        const livePreset = res.presets.find((p) => p.status === "live");
        if (livePreset) {
          setCodex(livePreset.codex);
        }
      })
      .catch(() => {
        // Fallback ignorieren
      });
  }, []);

  const selectedPreset = useMemo(
    () => eventsMeta?.presets.find((p) => p.codex === codex) ?? null,
    [eventsMeta, codex],
  );

  // GWC-Geschlecht automatisch an das gewählte Event anpassen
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

  // TV-Delay Spoiler-Schutz-Puffer für Live-Springen
  const {
    displayedData: data,
    pendingSnapshots,
    isHoldingForDelay,
  } = useTvDelayBuffer(rawData, tvDelaySec, liveMode === "live", `sj-${codex}`);

  // Favoriten-Warteschlange ("Dein Favorit in X Springern (~Y Min.)")
  const favoriteQueue = useMemo(() => {
    if (!data) return [];
    return computeFavoriteQueue(data, (name) => {
      const mk = getMarker(name);
      return Boolean(mk?.isFavorite || mk?.color);
    });
  }, [data, getMarker]);

  // Audio-Alert wenn ein markierter Springer <= 2 Plätze vor dem Start steht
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
          ? `${soon.name} (${soon.nation}) ist JETZT am Balken!`
          : `${soon.name} (${soon.nation}) in ${soon.jumpersAhead} Springer${soon.jumpersAhead === 1 ? "" : "n"} dran!`,
      detail: `Startnummer #${soon.bib}`,
      createdAt: Date.now(),
    });
  }, [data?.isLiveActive, favoriteQueue, codex, audioAlertsEnabled]);

  // Top-30-Final-Cut-Linie & mathematisch sichere "Q"-Qualifikanten (1. Durchgang)
  const top30Cut = useMemo(
    () =>
      computeTop30FinalCut(
        data?.standings ?? [],
        (data?.standings.length ?? 0) + (data?.nextJumpers.length ?? 0),
        Boolean(data?.isLiveActive),
      ),
    [data],
  );

  // Dynamische Nationen-Liste nach Anzahl der Starter im aktuellen Event
  const availableNations = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of data?.standings ?? []) {
      if (!r.nation) continue;
      counts.set(r.nation, (counts.get(r.nation) ?? 0) + 1);
    }
    const sorted = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([nat]) => nat);
    return sorted.length > 0 ? sorted.slice(0, 10) : ["AUT", "GER", "SLO", "NOR", "JPN", "POL"];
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

  // Gepinnte Favoriten & farblich markierte Springer aus der aktuellen Rangliste
  const pinnedMarkedRows = useMemo(() => {
    if (!data) return [];
    return data.standings
      .map((row) => ({ row, marker: getMarker(row.name) }))
      .filter((x) => Boolean(x.marker?.isFavorite || x.marker?.color));
  }, [data, getMarker]);

  const totalMarkedCount = Object.keys(markers).length;

  // Live-Hochrechnung Gesamtweltcup (Virtuelles Gelbes Trikot)
  const gwcProjection = useMemo(() => {
    const baseList =
      gwcGender === "l" ? eventsMeta?.overallWc.women ?? [] : eventsMeta?.overallWc.men ?? [];
    const raceRows = data?.standings ?? [];
    const eventMatchesGender =
      (gwcGender === "l" && (selectedPreset?.gender === "l" || data?.eventTitle.toLowerCase().includes("women"))) ||
      (gwcGender === "m" && selectedPreset?.gender !== "l" && !data?.eventTitle.toLowerCase().includes("women"));

    // Nur bei wirklich laufendem LIVE-Springen Live-Punkte draufrechnen (beendete Events sind in FIS-Standings schon enthalten)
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
      {/* 1. Klare Live-Daten-Statusleiste inkl. TV-Delay Spoiler-Schutz & Audio-Alerts */}
      <LiveStatusBar
        mode={liveMode}
        isFetching={isFetching}
        lastUpdatedIso={data?.fetchedAt ?? null}
        pollIntervalSec={pollIntervalSec}
        sourceLabel={`FIS Live-Timing (${data?.eventPlace ?? selectedPreset?.place ?? "FIS"})`}
        detailText={
          liveMode === "live"
            ? "Daten werden laufend in Echtzeit von FIS gezogen"
            : liveMode === "standby"
              ? "Schaltet automatisch auf LIVE, sobald das Springen startet"
              : selectedPreset?.date
                ? `Wettkampf vom ${selectedPreset.date}`
                : "Abgeschlossener Wettkampf"
        }
        onRefresh={loadLive}
        tvDelaySec={tvDelaySec}
        onChangeTvDelaySec={onChangeTvDelaySec}
        pendingSnapshots={pendingSnapshots}
        isHoldingForDelay={isHoldingForDelay}
        audioAlertsEnabled={audioAlertsEnabled}
        onToggleAudioAlerts={onToggleAudioAlerts}
        activeAlert={activeAlert}
        onDismissAlert={() => setActiveAlert(null)}
      />

      {/* 2. Automatischer Countdown zum nächsten Saison-Springen (aus deinem Kalender-Repo) */}
      {nextEv && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.6rem",
            padding: "0.55rem 0.9rem",
            marginBottom: "0.85rem",
            background: "rgba(56, 189, 248, 0.08)",
            border: "1px solid rgba(56, 189, 248, 0.3)",
            borderRadius: "12px",
            fontSize: "0.83rem",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem" }}>
            <span className="pill blue">🗓️ NÄCHSTES SPRINGEN</span>
            <strong>
              {nextEv.place} ({nextEv.country}) – {nextEv.gender === "m" ? "Herren" : nextEv.gender === "l" ? "Damen" : "Mixed"}{" "}
              {nextEv.discipline}
            </strong>
            {nextEv.startUtc && (
              <span className="muted-text num">
                {new Date(nextEv.startUtc).toLocaleString("de-DE", {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                Uhr
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
            <span className="pill green num">⏱️ {formatCountdown(nextEv.startUtc, nowMs)}</span>
            {nextEv.codex && nextEv.codex !== codex && (
              <button
                className="btn"
                style={{ fontSize: "0.74rem", padding: "0.24rem 0.6rem" }}
                onClick={() => {
                  setCodex(nextEv.codex!);
                  setHillOverrideId("auto");
                }}
              >
                Öffnen →
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3. Gepinnte Favoriten, Farb-Marker & Warteschlangen-Countdown */}
      {(pinnedMarkedRows.length > 0 || favoriteQueue.length > 0) && (
        <div
          className="panel"
          style={{
            marginBottom: "0.85rem",
            padding: "0.7rem 0.9rem",
            borderColor: "rgba(250, 204, 21, 0.35)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.5rem",
              gap: "0.5rem",
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#fde047" }}>
              ★ Deine markierten Springer ({pinnedMarkedRows.length} gewertet
              {favoriteQueue.length > 0 ? ` · ${favoriteQueue.length} in Warteschlange` : ""})
            </span>
            {!tvMode && (
              <button
                className="btn"
                style={{ fontSize: "0.7rem", padding: "0.18rem 0.5rem" }}
                onClick={clearAllMarkers}
                title={`Alle ${totalMarkedCount} gespeicherten Marker löschen`}
              >
                Alle Marker zurücksetzen
              </button>
            )}
          </div>

          {favoriteQueue.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", marginBottom: pinnedMarkedRows.length > 0 ? "0.55rem" : 0 }}>
              {favoriteQueue.map((fq) => (
                <span
                  key={`fq-${fq.bib}-${fq.name}`}
                  className={`pill ${fq.jumpersAhead === 0 ? "green" : fq.jumpersAhead <= 2 ? "yellow" : "blue"}`}
                  style={{ fontSize: "0.76rem", padding: "0.24rem 0.6rem" }}
                >
                  {fq.jumpersAhead === 0
                    ? `🟢 AM BALKEN: ${fq.name} (${fq.nation})`
                    : fq.jumpersAhead === 1
                      ? `🔥 ALS NÄCHSTES: ${fq.name} (${fq.nation})`
                      : `⏳ ${fq.name} (${fq.nation}) in ${fq.jumpersAhead} Springern (~${fq.estMinutes} Min.)`}
                </span>
              ))}
            </div>
          )}

          {pinnedMarkedRows.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
              {pinnedMarkedRows.map(({ row, marker }) => {
                const accent = marker?.color ?? "#facc15";
                const queueHit = favoriteQueue.find((q) => q.bib === row.bib);
                return (
                  <div
                    key={row.bib}
                    style={{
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
                    <strong className="num">P{row.rank ?? "—"}</strong>
                    <span>
                      {marker?.isFavorite && <span style={{ color: "#fde047", marginRight: "3px" }}>★</span>}
                      <strong>{row.name}</strong>{" "}
                      <span className="muted-text num">({row.nation})</span>
                    </span>
                    {marker?.label && (
                      <span
                        style={{
                          fontSize: "0.68rem",
                          fontWeight: 700,
                          padding: "0.06rem 0.38rem",
                          borderRadius: "4px",
                          background: accent,
                          color: "#090d16",
                        }}
                      >
                        {marker.label}
                      </span>
                    )}
                    <span className="num muted-text">
                      {row.r2Dist ?? row.r1Dist ?? "—"}m · {row.totalPts?.toFixed(1) ?? "—"} Pkt
                    </span>
                    {queueHit && queueHit.jumpersAhead > 0 && (
                      <span className="pill blue num" style={{ fontSize: "0.66rem", padding: "0.04rem 0.36rem" }}>
                        in {queueHit.jumpersAhead} (~{queueHit.estMinutes}m)
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. Wettkampf- & Schanzen-Auswahl (gesamte Saison automatisch aus Kalender-Repo!) */}
      <div className="controls-bar">
        <label style={{ fontSize: "0.8rem", color: "var(--muted)", fontWeight: 600 }}>
          Wettkampf:
        </label>
        <select
          value={codex}
          onChange={(e) => {
            setCodex(e.target.value);
            setHillOverrideId("auto");
          }}
          style={{ maxWidth: "420px" }}
        >
          {(eventsMeta?.presets ?? [
            { codex: "0017", label: "Wisla – Damen Einzel HS134", status: "finished" },
            { codex: "0010", label: "Titisee-Neustadt – Herren Einzel (Sa 12.12.)", status: "upcoming" },
          ]).map((p) => (
            <option key={p.codex} value={p.codex}>
              {p.status === "live" ? "🔴 LIVE: " : p.status === "upcoming" ? "⏳ " : "📦 "}
              {p.label}
            </option>
          ))}
        </select>

        <select
          value={hillOverrideId}
          onChange={(e) => setHillOverrideId(e.target.value)}
          title="Schanzen-Ansicht"
          style={{ marginLeft: "auto" }}
        >
          <option value="auto">🏔️ Schanze: Automatisch ({activeHill.place})</option>
          {SKI_JUMPING_HILLS.map((h) => (
            <option key={h.id} value={h.id}>
              {h.place} – {h.hillName} (HS{h.hillSize})
            </option>
          ))}
        </select>
      </div>

      {/* 5. Sub-Tabs */}
      <div className="sub-tabs">
        <button
          className={`sub-tab ${subTab === "live" ? "active" : ""}`}
          onClick={() => setSubTab("live")}
        >
          🏔️ Schanze &amp; Rangliste
        </button>
        <button
          className={`sub-tab ${subTab === "tactics" ? "active" : ""}`}
          onClick={() => setSubTab("tactics")}
        >
          🎯 Taktik, Coach-Request &amp; Vergleich
        </button>
        <button
          className={`sub-tab ${subTab === "ko" ? "active" : ""}`}
          onClick={() => setSubTab("ko")}
        >
          ⚡ Vierschanzentournee &amp; K.O.
        </button>
        <button
          className={`sub-tab ${subTab === "gwc" ? "active" : ""}`}
          onClick={() => setSubTab("gwc")}
        >
          🏆 Live-Gesamtweltcup (Gelbes Trikot)
        </button>
      </div>

      {error && <div className="err-banner">Fehler beim Laden von FIS Live: {error}</div>}

      {subTab === "gwc" ? (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                🏆 {gwcProjection.addLivePoints ? "Virtuelles Gelbes Trikot (Live-Hochrechnung)" : "Gesamtweltcup – Top 10"}
              </h3>
              <div className="muted-text" style={{ fontSize: "0.76rem", marginTop: "0.14rem" }}>
                {gwcProjection.addLivePoints
                  ? "Rechnet die aktuellen Live-Weltcuppunkte (100/80/60…) direkt auf den offiziellen FIS-Stand drauf!"
                  : "Offizieller FIS-Gesamtweltcup-Stand (schaltet bei laufendem Weltcup automatisch auf Live-Hochrechnung um)"}
              </div>
            </div>
            <div style={{ display: "flex", gap: "0.4rem" }}>
              <button
                className={`btn ${gwcGender === "m" ? "primary" : ""}`}
                onClick={() => setGwcGender("m")}
              >
                Herren
              </button>
              <button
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
                    ? `4px solid ${mk.color}`
                    : mk?.isFavorite
                      ? "4px solid #facc15"
                      : row.projectedRank === 1
                        ? "4px solid #eab308"
                        : undefined;
                  return (
                    <tr
                      key={row.name}
                      style={{
                        borderLeft,
                        background: mk?.color
                          ? `${mk.color}1c`
                          : mk?.isFavorite
                            ? "rgba(250,204,21,0.1)"
                            : favNations.includes(row.nation)
                              ? "rgba(56,189,248,0.08)"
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
                        <strong>{row.projectedRank}.</strong>
                      </td>
                      <td className="center num">
                        {row.rankDelta === null || row.rankDelta === 0 ? (
                          <span className="muted-text">—</span>
                        ) : row.rankDelta > 0 ? (
                          <span style={{ color: "#86efac", fontWeight: 700 }}>+{row.rankDelta} ↑</span>
                        ) : (
                          <span style={{ color: "#fca5a5", fontWeight: 700 }}>{row.rankDelta} ↓</span>
                        )}
                      </td>
                      <td>
                        {row.projectedRank === 1 && <span style={{ marginRight: "5px" }}>💛</span>}
                        <strong>{row.name}</strong>
                        {mk?.label && (
                          <span
                            style={{
                              marginLeft: "6px",
                              fontSize: "0.68rem",
                              fontWeight: 700,
                              padding: "0.06rem 0.38rem",
                              borderRadius: "4px",
                              background: mk.color ?? "#facc15",
                              color: "#090d16",
                            }}
                          >
                            {mk.label}
                          </span>
                        )}
                      </td>
                      <td className="num">{row.nation}</td>
                      <td className="right num muted-text">{row.basePoints}</td>
                      <td className="right num" style={{ color: row.liveRacePoints > 0 ? "#86efac" : "var(--muted)" }}>
                        {row.liveRacePoints > 0 ? `+${row.liveRacePoints}` : "—"}
                      </td>
                      <td className="right num">
                        <strong>{row.projectedPoints}</strong>
                      </td>
                      <td className="right num muted-text">
                        {row.gapToYellow === 0 ? "GELBES TRIKOT" : `-${row.gapToYellow}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : loading && !data ? (
        <div className="panel muted-text">Lade FIS-Daten…</div>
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

                <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                  {/* Aktueller Springer + Startampel */}
                  <div className="panel">
                    <div className="panel-header">
                      <h3 className="panel-title">
                        {data.isLiveActive ? "🎯 Aktuell auf dem Balken" : "🏅 Führende(r) / Referenz"}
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
                            <div style={{ fontSize: "1.25rem", fontWeight: 800 }}>
                              {data.currentJumper.name}
                            </div>
                            <div className="muted-text" style={{ fontSize: "0.82rem" }}>
                              Bib #{data.currentJumper.bib ?? "—"} ·{" "}
                              <strong>{data.currentJumper.nation || "—"}</strong>
                              {data.currentJumper.currentRank ? ` · Platz ${data.currentJumper.currentRank}` : ""}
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
                              ? "START FREI"
                              : data.currentJumper.light === "red"
                                ? "WINDPAUSE"
                                : data.currentJumper.light === "yellow"
                                  ? "BEREIT"
                                  : "BEENDET"}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: "0.82rem",
                            color: "#cbd5e1",
                            background: "var(--bg-elev)",
                            padding: "0.5rem 0.7rem",
                            borderRadius: "8px",
                            border: "1px solid var(--border)",
                            marginBottom: "0.75rem",
                          }}
                        >
                          {data.currentJumper.statusText}
                        </div>

                        <div className="kpi-strip">
                          <div className="kpi-box">
                            <div className="kpi-label">{data.isLiveActive ? "To Beat" : "Weite"}</div>
                            <div className="kpi-val num" style={{ color: "#86efac" }}>
                              {data.currentJumper.toBeatMeters !== null
                                ? `${data.currentJumper.toBeatMeters.toFixed(1)} m`
                                : "—"}
                            </div>
                          </div>
                          <div className="kpi-box">
                            <div className="kpi-label">Gate</div>
                            <div className="kpi-val num">{data.currentJumper.gate ?? "—"}</div>
                          </div>
                          <div className="kpi-box">
                            <div className="kpi-label">Wind-Comp</div>
                            <div
                              className="kpi-val num"
                              style={{
                                color:
                                  (data.currentJumper.windComp ?? 0) >= 0 ? "#fca5a5" : "#86efac",
                              }}
                            >
                              {fmtNum(data.currentJumper.windComp, 1, true)}
                            </div>
                          </div>
                          <div className="kpi-box">
                            <div className="kpi-label">Anlauf</div>
                            <div className="kpi-val num">
                              {data.currentJumper.speedKmh !== null
                                ? `${data.currentJumper.speedKmh.toFixed(1)}`
                                : "—"}
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="muted-text" style={{ fontSize: "0.85rem" }}>
                        Wettkampf hat noch nicht begonnen – sobald die FIS die Startliste und das Live-Signal freigibt, erscheinen hier automatisch Springer, Gate, Ampel &amp; Wind.
                      </div>
                    )}
                  </div>

                  {/* Als Nächstes */}
                  <div className="panel">
                    <div className="panel-header">
                      <h3 className="panel-title">⏭️ Als Nächstes (Startreihenfolge)</h3>
                    </div>
                    {data.nextJumpers.length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                        {data.nextJumpers.slice(0, 5).map((nj, i) => {
                          const mk = getMarker(nj.name);
                          const accent = mk?.color ?? (mk?.isFavorite ? "#facc15" : undefined);
                          return (
                            <div
                              key={`${nj.bib}-${i}`}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                padding: "0.48rem 0.7rem",
                                background: accent ? `${accent}18` : "var(--bg-elev)",
                                border: `1px solid ${accent ?? (favNations.includes(nj.nation) ? "rgba(56,189,248,0.5)" : "var(--border)")}`,
                                borderLeft: accent ? `4px solid ${accent}` : undefined,
                                borderRadius: "8px",
                                fontSize: "0.85rem",
                              }}
                            >
                              <span>
                                {mk?.isFavorite && <span style={{ color: "#fde047", marginRight: "4px" }}>★</span>}
                                <span className="num muted-text" style={{ marginRight: "0.5rem" }}>
                                  #{nj.bib}
                                </span>
                                <strong>{nj.name}</strong>
                              </span>
                              <span className="pill muted num">{nj.nation}</span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="muted-text" style={{ fontSize: "0.84rem" }}>
                        {liveMode === "standby"
                          ? "Startliste wird automatisch angezeigt, sobald sie von der FIS freigegeben wird."
                          : "Wettkampf abgeschlossen – keine weiteren Starter."}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Rangliste mit Favoriten-Stern, freiem Farb-Marker, Top-30-Cut-Line & Nationen-Filter */}
              <div className="panel" style={{ marginBottom: "1rem" }}>
                <div className="panel-header">
                  <div>
                    <h3 className="panel-title">
                      📊 Sprung-Telemetrie &amp; Rangliste ({displayedStandings.length}
                      {filterOnlyFavNations ? ` von ${data.standings.length}` : ""} Athleten)
                      {top30Cut.active && (
                        <span className="pill green">
                          ✂️ Top-30 Finale-Cut{top30Cut.cutPoints !== null ? `: ${top30Cut.cutPoints.toFixed(1)} Pkt` : ""}
                        </span>
                      )}
                    </h3>
                    <div className="muted-text" style={{ fontSize: "0.73rem", marginTop: "0.12rem" }}>
                      <strong>☆</strong> Favorit · <strong>●</strong> Freie Marker-Farbe ·{" "}
                      <strong>A/B</strong> Direktvergleich
                      {top30Cut.active && " · Grünes Q = rechnerisch sicher im 2. Durchgang"}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`btn ${filterOnlyFavNations ? "primary" : ""}`}
                      style={{ padding: "0.22rem 0.55rem", fontSize: "0.73rem" }}
                      onClick={() => setFilterOnlyFavNations((v) => !v)}
                      title="Zwischen Hervorheben und Filtern auf gewählte Nationen umschalten"
                    >
                      {filterOnlyFavNations ? "🔍 Nur gewählte Nationen" : "🎨 Nationen hervorheben"}
                    </button>
                    {availableNations.map((nat) => (
                      <button
                        key={nat}
                        className={`btn ${favNations.includes(nat) ? "active-live" : ""}`}
                        style={{ padding: "0.22rem 0.5rem", fontSize: "0.74rem" }}
                        onClick={() => toggleNation(nat)}
                      >
                        {nat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="table-wrap" style={{ maxHeight: "520px" }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="center">Marker</th>
                        <th className="center">A/B</th>
                        <th className="right">Rk</th>
                        <th className="right">Bib</th>
                        <th>Name</th>
                        <th>NSA</th>
                        <th className="right">R1 (m)</th>
                        <th className="right">R2 (m)</th>
                        <th className="right">Speed</th>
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
                              ? "#86efac"
                              : r.windMs < -0.1
                                ? "#fca5a5"
                                : "var(--muted)";
                        const rowBg = mk?.color
                          ? `${mk.color}20`
                          : mk?.isFavorite
                            ? "rgba(250, 204, 21, 0.12)"
                            : isFavNat
                              ? "rgba(56, 189, 248, 0.1)"
                              : undefined;
                        const borderLeft = mk?.color
                          ? `4px solid ${mk.color}`
                          : mk?.isFavorite
                            ? "4px solid #facc15"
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
                                  className="btn"
                                  style={{
                                    padding: "0.1rem 0.32rem",
                                    fontSize: "0.68rem",
                                    background: isA ? "#38bdf8" : undefined,
                                    color: isA ? "#062133" : undefined,
                                  }}
                                  onClick={() => {
                                    setCompareBibA(r.bib);
                                    if (compareBibB !== null) setSubTab("tactics");
                                  }}
                                  title="Als Springer A vergleichen"
                                >
                                  A
                                </button>
                                <button
                                  className="btn"
                                  style={{
                                    padding: "0.1rem 0.32rem",
                                    fontSize: "0.68rem",
                                    background: isB ? "#fb923c" : undefined,
                                    color: isB ? "#260f03" : undefined,
                                  }}
                                  onClick={() => {
                                    setCompareBibB(r.bib);
                                    if (compareBibA !== null) setSubTab("tactics");
                                  }}
                                  title="Als Springer B vergleichen"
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
                                  style={{ marginLeft: "4px", padding: "0 0.28rem", fontSize: "0.62rem" }}
                                  title="Mathematisch sicher im 2. Durchgang (Top 30)"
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
                                    fontSize: "0.66rem",
                                    fontWeight: 800,
                                    padding: "0.05rem 0.36rem",
                                    borderRadius: "4px",
                                    background: mk.color ?? "#facc15",
                                    color: "#090d16",
                                  }}
                                >
                                  {mk.label}
                                </span>
                              )}
                            </td>
                            <td className="num">{r.nation}</td>
                            <td className="right num">{fmtNum(r.r1Dist, 1)}</td>
                            <td className="right num">{fmtNum(r.r2Dist, 1)}</td>
                            <td className="right num">{fmtNum(r.speedKmh, 1)}</td>
                            <td className="right num" style={{ color: windCol }}>
                              {fmtNum(r.windMs, 2, true)}
                            </td>
                            <td className="right num">{fmtNum(r.windComp, 1, true)}</td>
                            <td className="right num">{r.gate ?? "—"}</td>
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
                              ? "Keine Athleten für die gewählten Nationen im Feld – deaktiviere den Filter oder wähle weitere Nationen."
                              : "Für dieses Springen liegen noch keine Live-Sprungdaten vor – die App prüft automatisch alle 15 Sekunden auf den Start."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Anlaufspur- & Wind-Trend-Diagramm direkt unter der Rangliste */}
              {!tvMode && <InrunWindTrendChart rows={data.standings} />}
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
