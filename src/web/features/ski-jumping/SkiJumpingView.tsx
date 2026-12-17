import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SKI_JUMPING_HILLS,
  matchHillProfile,
} from "../../../shared/hills";
import type {
  SkiCupCode,
  SkiCupStandingsSeasonPayload,
  SkiJumpingEventsPayload,
  SkiJumpingLivePayload,
} from "../../../shared/ski-jumping";
import { AppSheet } from "../../components/AppSheet";
import {
  IconBell,
  IconChevronDown,
  IconClock,
  IconFilter,
  IconRefresh,
  IconTrophy,
  IconX,
} from "../../components/Icons";
import type { LiveDataMode } from "../../components/LiveStatusBar";
import {
  getSkiJumpingEvents,
  getSkiJumpingLive,
  getSkiJumpingStandings,
} from "../../lib/api";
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
  normalizeAthleteKey,
} from "./analytics";
import { AthleteCareerModal } from "./AthleteCareerModal";
import { CareerHeadToHeadPanel } from "./CareerHeadToHeadPanel";
import { FavoritesHomePanel } from "./FavoritesHomePanel";
import { FourHillsKoPanel } from "./FourHillsKoPanel";
import { HillsDatabasePanel } from "./HillsDatabasePanel";
import { HillWindVisualizer } from "./HillWindVisualizer";
import { MarkerControls } from "./MarkerPopover";
import { MARKER_COLOR_PRESETS, useJumperMarkers } from "./markers";
import { MedalsArchivePanel } from "./MedalsArchivePanel";
import { SeasonCalendarPanel } from "./SeasonCalendarPanel";
import { SkiJumpingTacticsPanel } from "./SkiJumpingTacticsPanel";
import { SkiNewsPanel } from "./SkiNewsPanel";
import { useBerkutschiLiveStream } from "./useBerkutschiLiveStream";
import { TippspielPanel } from "../tippspiel/TippspielPanel";

export type SkiTab = "live" | "tactics" | "ko" | "gwc" | "tipps";

interface Props {
  activeTab: SkiTab;
  onChangeTab: (tab: SkiTab) => void;
  tvDelaySec: number;
  audioAlertsEnabled: boolean;
  tvMode: boolean;
}

function fmtNum(v: number | null, digits = 1, plus = false): string {
  if (v === null || !Number.isFinite(v)) return "—";
  const sign = plus && v > 0 ? "+" : "";
  return `${sign}${v.toFixed(digits)}`;
}

function formatTimeDe(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatCountdown(targetIso: string | null, nowMs: number): string {
  if (!targetIso) return "Zeit folgt";
  const diffSec = Math.floor((Date.parse(targetIso) - nowMs) / 1000);
  if (diffSec <= 0) return "Startet…";
  const d = Math.floor(diffSec / 86400);
  const h = Math.floor((diffSec % 86400) / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  if (d > 0) return `${d}T ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

function formatStartLabelDe(iso: string | null, dateStr: string, nowMs: number): string {
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);
  const tomorrowStr = new Date(nowMs + 86400_000).toISOString().slice(0, 10);
  const dayPrefix =
    dateStr === todayStr
      ? "Heute"
      : dateStr === tomorrowStr
        ? "Morgen"
        : dateStr.split("-").reverse().slice(0, 2).join(".");
  if (!iso) return dayPrefix;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return dayPrefix;
  const timeStr = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return `${dayPrefix}, ${timeStr} Uhr`;
}

const GWC_CUP_FILTERS: Array<{ id: SkiCupCode; label: string; shortLabel: string }> = [
  { id: "WC", label: "Gesamtweltcup", shortLabel: "Weltcup" },
  { id: "4H", label: "Vierschanzentournee", shortLabel: "Tournee" },
  { id: "SF", label: "Skiflug-Weltcup", shortLabel: "Skifliegen" },
  { id: "RAW", label: "RAW AIR", shortLabel: "RAW AIR" },
  { id: "NC", label: "Nationencup", shortLabel: "Nationen" },
  { id: "GP", label: "Grand Prix", shortLabel: "Grand Prix" },
  { id: "COC", label: "Continental Cup", shortLabel: "COC" },
];

function getDefaultSeasonCode(): number {
  const d = new Date();
  return d.getMonth() + 1 >= 7 ? d.getFullYear() + 1 : d.getFullYear();
}

function formatSeasonLabel(seasonCode: number): string {
  return `${seasonCode - 1}/${String(seasonCode).slice(-2)}`;
}

export function SkiJumpingView({
  activeTab,
  onChangeTab,
  tvDelaySec,
  audioAlertsEnabled,
  tvMode,
}: Props) {
  const [eventsMeta, setEventsMeta] = useState<SkiJumpingEventsPayload | null>(null);
  const [eventsLoaded, setEventsLoaded] = useState<boolean>(false);
  const [lastEventsCheckAt, setLastEventsCheckAt] = useState<string | null>(null);
  // Standardmäßig Auto-Live: `codex === null` solange kein Bewerb live ist (kein automatisches Archiv!)
  const [codex, setCodex] = useState<string | null>(null);
  const [selectedRound, setSelectedRound] = useState<string | null>(null);
  const [towerMode, setTowerMode] = useState<"standings" | "startlist">("standings");
  const [tacticsSubTab, setTacticsSubTab] = useState<"race" | "h2h" | "hills">("race");
  const [calendarSubTab, setCalendarSubTab] = useState<"calendar" | "ko" | "medals" | "news">("calendar");
  const [isManualSelection, setIsManualSelection] = useState<boolean>(false);
  const [rawData, setRawData] = useState<SkiJumpingLivePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [favNations, setFavNations] = useState<string[]>([]);
  const [filterOnlyFavNations, setFilterOnlyFavNations] = useState<boolean>(false);
  const [hillOverrideId, setHillOverrideId] = useState<string>("auto");
  const [compareBibA, setCompareBibA] = useState<number | null>(null);
  const [compareBibB, setCompareBibB] = useState<number | null>(null);
  const [gwcGender, setGwcGender] = useState<"m" | "l">("m");
  const defaultSeasonCode = useMemo(() => getDefaultSeasonCode(), []);
  const [gwcSeason, setGwcSeason] = useState<number>(() => getDefaultSeasonCode());
  const [gwcCup, setGwcCup] = useState<SkiCupCode>("WC");
  const [gwcSeasonData, setGwcSeasonData] = useState<SkiCupStandingsSeasonPayload | null>(null);
  const [gwcLoading, setGwcLoading] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeAlert, setActiveAlert] = useState<AlertNotice | null>(null);

  // Event-Drawer & aufklappbare Athleten-Zeile + FIS Karriere-Profil
  const [eventSheetOpen, setEventSheetOpen] = useState<boolean>(false);
  const [eventSearch, setEventSearch] = useState<string>("");
  const [gwcSearch, setGwcSearch] = useState<string>("");
  const [gwcNationFilter, setGwcNationFilter] = useState<string>("ALL");
  const [selectedAthlete, setSelectedAthlete] = useState<{
    competitorId: string;
    name: string;
    nation: string;
  } | null>(null);
  const [expandedBib, setExpandedBib] = useState<number | null>(null);
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});

  const { markers, getMarker, toggleFavorite, setCustomColor, clearAllMarkers } = useJumperMarkers();

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isManualRef = useRef(isManualSelection);
  isManualRef.current = isManualSelection;
  const codexRef = useRef(codex);
  codexRef.current = codex;
  const audioAlertsRef = useRef(audioAlertsEnabled);
  audioAlertsRef.current = audioAlertsEnabled;
  const eventsLoadedRef = useRef(eventsLoaded);
  eventsLoadedRef.current = eventsLoaded;

  const refreshEvents = useCallback(async () => {
    try {
      const res = await getSkiJumpingEvents();
      setEventsMeta(res);
      setEventsLoaded(true);
      setLastEventsCheckAt(new Date().toISOString());

      const livePreset = res.presets.find((p) => p.status === "live") ?? null;
      if (!isManualRef.current) {
        if (livePreset) {
          if (codexRef.current !== livePreset.codex) {
            setCodex(livePreset.codex);
            setSelectedRound(null);
            setHillOverrideId("auto");
            if (codexRef.current !== null || eventsLoadedRef.current) {
              if (audioAlertsRef.current) playAlertTone("favorite");
              setActiveAlert({
                id: `live-start-${livePreset.codex}`,
                kind: "favorite",
                title: `Live gestartet · ${livePreset.place}`,
                detail: livePreset.label,
                createdAt: Date.now(),
              });
            }
          }
        } else if (codexRef.current !== null) {
          // Kein Bewerb mehr live im Auto-Modus → zurück in sauberen Standby (kein Archiv!)
          setCodex(null);
          setSelectedRound(null);
          setRawData(null);
        }
      }
    } catch {
      setEventsLoaded(true);
    }
  }, []);

  useEffect(() => {
    refreshEvents();
  }, [refreshEvents]);

  const activeLivePreset = useMemo(
    () => eventsMeta?.presets.find((p) => p.status === "live") ?? null,
    [eventsMeta],
  );

  const selectedPreset = useMemo(
    () => (codex ? eventsMeta?.presets.find((p) => p.codex === codex) ?? null : null),
    [eventsMeta, codex],
  );

  useEffect(() => {
    if (selectedPreset?.gender === "l") setGwcGender("l");
    else if (selectedPreset?.gender === "m") setGwcGender("m");
    else if (rawData?.eventTitle.toLowerCase().includes("women")) setGwcGender("l");
  }, [selectedPreset?.gender, rawData?.eventTitle]);

  const loadLive = useCallback(async () => {
    if (!codex) {
      setRawData(null);
      setLoading(false);
      setIsFetching(false);
      return;
    }
    setIsFetching(true);
    setError(null);
    try {
      const payload = await getSkiJumpingLive(codex, selectedRound);
      setRawData(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
      setIsFetching(false);
    }
  }, [codex, selectedRound]);

  useEffect(() => {
    if (!codex) {
      setRawData(null);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setExpandedBib(null);
    loadLive();
  }, [codex, loadLive]);

  const liveMode: LiveDataMode = useMemo(() => {
    if (!codex) return "standby";
    if (rawData?.isLiveActive) return "live";
    if (selectedPreset?.status === "upcoming") return "standby";
    if (rawData && rawData.standings.length === 0) return "standby";
    return "archive";
  }, [codex, rawData, selectedPreset]);

  // Kontinuierliche Auto-Discovery: prüft alle 20s im Standby (und alle 45s während Live), ob ein Bewerb startet/wechselt!
  useEffect(() => {
    const intervalMs = liveMode === "live" ? 45_000 : 20_000;
    const id = window.setInterval(() => refreshEvents(), intervalMs);
    return () => window.clearInterval(id);
  }, [liveMode, refreshEvents]);

  const pollIntervalSec = !codex ? null : liveMode === "live" ? 3 : liveMode === "standby" ? 15 : null;

  useEffect(() => {
    if (!pollIntervalSec) return;
    const id = window.setInterval(() => loadLive(), pollIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [pollIntervalSec, loadLive]);

  const resolvedHillSize = rawData?.hillSize ?? selectedPreset?.hillSize ?? 134;
  const bkStream = useBerkutschiLiveStream(
    codex,
    liveMode === "live",
    resolvedHillSize,
    rawData?.currentJumper ?? null,
  );

  // Wenn TV-Delay auf 0s steht und der WebSocket ein frischeres Echtzeit-Paket als HTTP liefert,
  // patchen wir Wind, Ampel, Anlauf & Weite direkt ohne 3-Sekunden-Verzögerung!
  const effectiveRawData = useMemo(() => {
    if (!rawData || !bkStream.livePatch || liveMode !== "live") return rawData;
    const fetchedMs = Date.parse(rawData.fetchedAt);
    if (Number.isFinite(fetchedMs) && bkStream.livePatch.receivedAtMs <= fetchedMs) {
      return rawData;
    }
    const p = bkStream.livePatch;
    const baseCur = rawData.currentJumper;
    const nextJumper = baseCur
      ? {
          ...baseCur,
          bib: p.bib ?? baseCur.bib,
          name: p.name ?? baseCur.name,
          nation: p.nation ?? baseCur.nation,
          light: p.light ?? baseCur.light,
          gate: p.gate ?? baseCur.gate,
          toBeatMeters: p.toBeatMeters ?? baseCur.toBeatMeters,
          windMs: p.windMs ?? baseCur.windMs,
          windComp: p.windComp ?? baseCur.windComp,
          speedKmh: p.speedKmh ?? baseCur.speedKmh,
          lastDistM: p.lastDistM ?? baseCur.lastDistM,
        }
      : null;
    return {
      ...rawData,
      currentJumper: nextJumper,
      windAverageMs: p.windMs ?? rawData.windAverageMs,
    };
  }, [rawData, bkStream.livePatch, liveMode]);

  const {
    displayedData: data,
    pendingSnapshots,
    isHoldingForDelay,
  } = useTvDelayBuffer(
    effectiveRawData,
    tvDelaySec,
    liveMode === "live" && !selectedRound,
    `sj-${codex ?? "standby"}-${selectedRound ?? "cur"}`,
  );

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
    return sorted.length > 0 ? sorted.slice(0, 8) : ["AUT", "GER", "SLO", "NOR", "JPN", "POL"];
  }, [data?.standings]);

  const displayedStandings = useMemo(() => {
    const list = data?.standings ?? [];
    if (!filterOnlyFavNations || favNations.length === 0) return list;
    return list.filter((r) => favNations.includes(r.nation));
  }, [data?.standings, filterOnlyFavNations, favNations]);

  const displayedStartlist = useMemo(() => {
    const list = data?.startlist ?? [];
    if (!filterOnlyFavNations || favNations.length === 0) return list;
    return list.filter((r) => favNations.includes(r.nation));
  }, [data?.startlist, filterOnlyFavNations, favNations]);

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

  const competitorIdByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const list of [eventsMeta?.overallWc.men ?? [], eventsMeta?.overallWc.women ?? []]) {
      for (const e of list) {
        if (e.competitorId) {
          map.set(normalizeAthleteKey(e.name), e.competitorId);
        }
      }
    }
    return map;
  }, [eventsMeta]);

  // Saison- & Cup-Standings (WC, 4H, SF, RAW, NC, GP, COC) für den Weltcup-Tab laden
  useEffect(() => {
    if (activeTab !== "gwc") return;
    let cancelled = false;
    setGwcLoading(true);
    getSkiJumpingStandings(gwcSeason)
      .catch(async () => {
        // Direkter GitHub-Pages-CDN-Fallback falls Worker kurz klemmt
        const [idxR, sR] = await Promise.all([
          fetch("https://kuestenzuastand.github.io/fis-skispringen-kalender/standings/index.json"),
          fetch(`https://kuestenzuastand.github.io/fis-skispringen-kalender/standings/${gwcSeason}.json`),
        ]);
        if (!sR.ok) throw new Error("Standings nicht verfügbar");
        const sJson = (await sR.json()) as SkiCupStandingsSeasonPayload;
        const idxJson = idxR.ok ? ((await idxR.json()) as { seasons?: number[] }) : null;
        return {
          ...sJson,
          availableSeasons: idxJson?.seasons ?? Array.from({ length: 10 }, (_, i) => defaultSeasonCode - i),
        };
      })
      .then((res) => {
        if (!cancelled) setGwcSeasonData(res);
      })
      .catch(() => {
        if (!cancelled) setGwcSeasonData(null);
      })
      .finally(() => {
        if (!cancelled) setGwcLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, gwcSeason, defaultSeasonCode]);

  const gwcAvailableSeasons = useMemo(() => {
    if (gwcSeasonData?.availableSeasons && gwcSeasonData.availableSeasons.length > 0) {
      return gwcSeasonData.availableSeasons;
    }
    return Array.from({ length: 10 }, (_, i) => defaultSeasonCode - i);
  }, [gwcSeasonData?.availableSeasons, defaultSeasonCode]);

  const gwcGenderCups = useMemo(
    () => (gwcSeasonData?.cups?.[gwcGender] ?? {}),
    [gwcSeasonData, gwcGender],
  );

  const gwcProjection = useMemo(() => {
    const isCurrentSeasonWc = gwcSeason === defaultSeasonCode && gwcCup === "WC";
    const fromSeasonCup = gwcGenderCups[gwcCup];
    const baseList =
      fromSeasonCup ??
      (isCurrentSeasonWc
        ? gwcGender === "l"
          ? eventsMeta?.overallWc.women ?? []
          : eventsMeta?.overallWc.men ?? []
        : []);
    const raceRows = data?.standings ?? [];
    const eventMatchesGender =
      (gwcGender === "l" && (selectedPreset?.gender === "l" || data?.eventTitle.toLowerCase().includes("women"))) ||
      (gwcGender === "m" && selectedPreset?.gender !== "l" && !data?.eventTitle.toLowerCase().includes("women"));

    const addLivePoints = Boolean(isCurrentSeasonWc && data?.isLiveActive && eventMatchesGender);
    return {
      addLivePoints,
      rows: computeLiveWcProjection(baseList, isCurrentSeasonWc && eventMatchesGender ? raceRows : [], addLivePoints),
    };
  }, [gwcSeason, defaultSeasonCode, gwcCup, gwcGenderCups, gwcGender, eventsMeta, data, selectedPreset]);

  const filteredGwcRows = useMemo(() => {
    const q = gwcSearch.trim().toLowerCase();
    return gwcProjection.rows.filter((r) => {
      if (gwcNationFilter !== "ALL" && r.nation !== gwcNationFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.nation.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [gwcProjection.rows, gwcSearch, gwcNationFilter]);

  const gwcTopNations = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of gwcProjection.rows) {
      if (!r.nation) continue;
      counts.set(r.nation, (counts.get(r.nation) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 7)
      .map(([nat]) => nat);
  }, [gwcProjection.rows]);

  const filteredPresets = useMemo(() => {
    const all = eventsMeta?.presets ?? [];
    const q = eventSearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter((p) => p.label.toLowerCase().includes(q) || p.place.toLowerCase().includes(q));
  }, [eventsMeta, eventSearch]);

  const upcomingPresets = useMemo(
    () => (eventsMeta?.presets ?? []).filter((p) => p.status === "upcoming").slice(0, 4),
    [eventsMeta],
  );

  const selectManualCodex = (nextCodex: string) => {
    setIsManualSelection(true);
    setCodex(nextCodex);
    setSelectedRound(null);
    setHillOverrideId("auto");
    setEventSheetOpen(false);
  };

  const switchToAutoLive = () => {
    setIsManualSelection(false);
    setSelectedRound(null);
    setHillOverrideId("auto");
    setEventSheetOpen(false);
    if (activeLivePreset) {
      setCodex(activeLivePreset.codex);
    } else {
      setCodex(null);
      setRawData(null);
    }
    refreshEvents();
  };

  const toggleNation = (nat: string) => {
    setFavNations((prev) =>
      prev.includes(nat) ? prev.filter((n) => n !== nat) : [...prev, nat],
    );
  };

  const nextEv = eventsMeta?.nextUpcoming ?? null;
  const meterVal = hillMeterValue(activeHill.hillSize);

  return (
    <div>
      {/* 1. MINIMALER 46px STAGE HEADER (Event-Titel klickbar für Sheet, kein Dropdown-Chaos) */}
      <div className="stage-header">
        <button
          type="button"
          className="stage-event-btn"
          onClick={() => setEventSheetOpen(true)}
          title="Wettkampf & Schanze wechseln"
        >
          <span className={`status-badge ${liveMode}`}>
            {liveMode !== "archive" && <span className="pulse-dot" />}
            {liveMode === "live" ? "Live" : liveMode === "standby" ? "Standby" : "Archiv"}
          </span>
          <div style={{ minWidth: 0 }}>
            <div className="stage-event-title">
              {codex
                ? `${selectedPreset?.place ?? data?.eventPlace ?? "Skispringen"} · HS${activeHill.hillSize}`
                : "Kein Bewerb live"}
            </div>
            <div className="stage-event-meta">
              {codex
                ? selectedPreset?.label ?? data?.eventTitle ?? "FIS Weltcup"
                : "Auto-Live aktiv · wechselt automatisch bei Bewerbsstart"}
            </div>
          </div>
          <IconChevronDown size={15} style={{ color: "var(--muted)", flexShrink: 0 }} />
        </button>

        <div className="stage-actions">
          {isManualSelection && (
            <button
              type="button"
              className="btn active-live"
              style={{ fontSize: "0.73rem", padding: "0.3rem 0.6rem" }}
              onClick={switchToAutoLive}
              title="Zurück zu Auto-Live (zeigt automatisch nur laufende Bewerbe)"
            >
              Auto-Live
            </button>
          )}

          {nextEv && !tvMode && (
            <button
              type="button"
              className="btn"
              style={{ fontSize: "0.73rem", padding: "0.3rem 0.55rem" }}
              onClick={() => setEventSheetOpen(true)}
              title={`Nächstes Springen: ${nextEv.place} (${nextEv.discipline})`}
            >
              <IconClock size={13} style={{ color: "var(--sport-accent)" }} />
              <span className="num" style={{ color: "var(--sport-accent)" }}>
                {formatCountdown(nextEv.startUtc, nowMs)}
              </span>
            </button>
          )}

          {tvDelaySec > 0 && liveMode === "live" && (
            <span className="pill blue num">
              -{tvDelaySec}s {isHoldingForDelay ? "…" : `(${pendingSnapshots})`}
            </span>
          )}

          <span className="num muted-text hide-mobile" style={{ fontSize: "0.72rem", display: tvMode ? "none" : undefined }}>
            {isFetching ? "Lädt…" : formatTimeDe(data?.fetchedAt ?? lastEventsCheckAt)}
          </span>

          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              refreshEvents();
              if (codex) loadLive();
            }}
            disabled={isFetching}
            aria-label="Aktualisieren"
          >
            <IconRefresh size={15} />
          </button>
        </div>
      </div>

      {/* Live-Banner wenn manuell ein Archiv offen ist, während ein echter Bewerb startet */}
      {isManualSelection && activeLivePreset && activeLivePreset.codex !== codex && (
        <div
          className="alert-toast"
          style={{ borderLeftColor: "var(--green)", background: "rgba(0, 210, 122, 0.1)" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <span className="pill live">
              <span className="pulse-dot" /> Live gestartet
            </span>
            <strong>{activeLivePreset.label}</strong>
          </div>
          <button
            type="button"
            className="btn primary"
            style={{ fontSize: "0.74rem", padding: "0.28rem 0.65rem" }}
            onClick={switchToAutoLive}
          >
            Jetzt zu Live wechseln
          </button>
        </div>
      )}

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

      {/* Kompakte Watchlist (nur wenn Springer markiert) */}
      {(pinnedMarkedRows.length > 0 || favoriteQueue.length > 0) && (
        <div className="watchlist-bar">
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
                onClick={() => {
                  onChangeTab("live");
                  setExpandedBib(expandedBib === row.bib ? null : row.bib);
                }}
                style={{ borderLeft: `3px solid ${accent}` }}
              >
                <strong className="num" style={{ color: accent }}>P{row.rank ?? "—"}</strong>
                <span>
                  {marker?.isFavorite && <span style={{ color: "#f5b82e", marginRight: 3 }}>★</span>}
                  <strong>{row.name}</strong>
                </span>
                {marker?.label && (
                  <span style={{ fontSize: "0.64rem", fontWeight: 700, padding: "1px 5px", borderRadius: 4, background: accent, color: "#06080d" }}>
                    {marker.label}
                  </span>
                )}
                <span className="num muted-text" style={{ fontSize: "0.72rem" }}>
                  {row.r2Dist ?? row.r1Dist ?? "—"}m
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

      {error && <div className="err-banner">FIS Live Hinweis: {error}</div>}

      {/* =========================================================
          TAB 4: WELTCUP & WERTUNGEN (Saison- & Cup-Filter + Klick für Karriere)
         ========================================================= */}
      {activeTab === "gwc" ? (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <IconTrophy size={16} />
                {gwcProjection.addLivePoints
                  ? "Virtuelles Gelbes Trikot"
                  : GWC_CUP_FILTERS.find((c) => c.id === gwcCup)?.label ?? "Gesamtweltcup"}
                <span className="pill blue num">{formatSeasonLabel(gwcSeason)}</span>
                <span className="pill muted num">{gwcProjection.rows.length}</span>
              </h3>
              <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "0.14rem" }}>
                {gwcProjection.addLivePoints
                  ? "Live-Hochrechnung aus laufendem Bewerb · Springer anklicken für Karriere-Historie"
                  : gwcCup === "NC"
                    ? "Offizielle FIS-Nationencup-Wertung"
                    : "Offizielle FIS-Wertung · Springer anklicken für Ergebnisse aller Saisons"}
              </div>
            </div>
            <div style={{ display: "flex", gap: "0.35rem", alignItems: "center", flexWrap: "wrap" }}>
              <select
                value={gwcSeason}
                onChange={(e) => {
                  setGwcSeason(Number(e.target.value));
                  setGwcNationFilter("ALL");
                }}
                aria-label="Saison wählen"
                style={{ padding: "0.3rem 0.55rem", fontSize: "0.78rem" }}
              >
                {gwcAvailableSeasons.map((s) => (
                  <option key={s} value={s}>
                    Saison {formatSeasonLabel(s)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={`btn ${gwcGender === "m" ? "primary" : ""}`}
                onClick={() => {
                  setGwcGender("m");
                  setGwcNationFilter("ALL");
                }}
              >
                Herren
              </button>
              <button
                type="button"
                className={`btn ${gwcGender === "l" ? "primary" : ""}`}
                onClick={() => {
                  setGwcGender("l");
                  setGwcNationFilter("ALL");
                }}
              >
                Damen
              </button>
            </div>
          </div>

          {/* Wettbewerbs-/Cup-Filter (Gesamtweltcup, Vierschanzentournee, Skifliegen, RAW AIR, Nationencup, GP, COC) */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.32rem", marginBottom: "0.65rem" }}>
            {GWC_CUP_FILTERS.map((cup) => {
              const list = gwcGenderCups[cup.id];
              const count =
                list?.length ??
                (cup.id === "WC" && gwcSeason === defaultSeasonCode
                  ? (gwcGender === "l" ? eventsMeta?.overallWc.women.length : eventsMeta?.overallWc.men.length) ?? 0
                  : 0);
              const isSelected = gwcCup === cup.id;
              return (
                <button
                  key={cup.id}
                  type="button"
                  className={`btn ${isSelected ? "primary" : ""}`}
                  style={{
                    padding: "0.26rem 0.55rem",
                    fontSize: "0.73rem",
                    opacity: count === 0 && !isSelected && !gwcLoading ? 0.52 : 1,
                  }}
                  onClick={() => {
                    setGwcCup(cup.id);
                    setGwcNationFilter("ALL");
                  }}
                >
                  <span>{cup.label}</span>
                  {count > 0 && (
                    <span className="num" style={{ opacity: 0.72, fontSize: "0.66rem" }}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Suche & Nationen-Filter für die komplette Liste */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", alignItems: "center", marginBottom: "0.65rem" }}>
            <input
              type="text"
              placeholder={gwcCup === "NC" ? "Nation suchen…" : "Springer oder Nation suchen…"}
              value={gwcSearch}
              onChange={(e) => setGwcSearch(e.target.value)}
              style={{ flex: "1 1 180px", minWidth: 0 }}
            />
            {gwcCup !== "NC" && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.28rem" }}>
                <button
                  type="button"
                  className={`btn ${gwcNationFilter === "ALL" ? "active-live" : ""}`}
                  style={{ padding: "0.22rem 0.48rem", fontSize: "0.71rem" }}
                  onClick={() => setGwcNationFilter("ALL")}
                >
                  Alle
                </button>
                {gwcTopNations.map((nat) => (
                  <button
                    key={nat}
                    type="button"
                    className={`btn ${gwcNationFilter === nat ? "active-live" : ""}`}
                    style={{ padding: "0.22rem 0.48rem", fontSize: "0.71rem" }}
                    onClick={() => setGwcNationFilter(gwcNationFilter === nat ? "ALL" : nat)}
                  >
                    {nat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {gwcLoading && gwcProjection.rows.length === 0 ? (
            <div className="muted-text center" style={{ padding: "1.5rem 1rem", fontSize: "0.84rem" }}>
              Lade FIS-Wertung für Saison {formatSeasonLabel(gwcSeason)}…
            </div>
          ) : (
            <div className="lb-list">
              {filteredGwcRows.map((row) => {
                const isNationsCup = gwcCup === "NC";
                const mk = isNationsCup ? undefined : getMarker(row.name);
                const accent = mk?.color ?? (mk?.isFavorite || row.projectedRank === 1 ? "#f5b82e" : "var(--border-bright)");
                const compId = isNationsCup
                  ? null
                  : row.competitorId ?? competitorIdByName.get(normalizeAthleteKey(row.name)) ?? null;
                return (
                  <div key={`${gwcSeason}-${gwcCup}-${row.name}-${row.competitorId ?? row.projectedRank}`} className="lb-item">
                    <div
                      className="lb-row"
                      role={compId ? "button" : undefined}
                      tabIndex={compId ? 0 : undefined}
                      style={{ cursor: compId ? "pointer" : "default" }}
                      onClick={() => {
                        if (compId) {
                          setSelectedAthlete({ competitorId: compId, name: row.name, nation: row.nation });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (compId && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          setSelectedAthlete({ competitorId: compId, name: row.name, nation: row.nation });
                        }
                      }}
                      title={compId ? `${row.name} – FIS Karriere & alle Saison-Ergebnisse öffnen` : undefined}
                    >
                      <div className="lb-left">
                        <span className={`lb-rank ${row.projectedRank <= 3 ? "top3" : ""}`}>
                          {row.projectedRank}
                        </span>
                        <span className="lb-color-bar" style={{ background: accent }} />
                        <div className="lb-identity">
                          <div className="lb-name-line">
                            {mk?.isFavorite && <span style={{ color: "#f5b82e" }}>★</span>}
                            <span>{row.name}</span>
                            {row.projectedRank === 1 && (
                              <span className="pill yellow">
                                {gwcCup === "WC" ? "Gelb" : gwcCup === "4H" ? "Adler" : "Führt"}
                              </span>
                            )}
                            {mk?.label && (
                              <span style={{ fontSize: "0.62rem", fontWeight: 700, padding: "1px 5px", borderRadius: 4, background: accent, color: "#06080d" }}>
                                {mk.label}
                              </span>
                            )}
                          </div>
                          <div className="lb-sub-line num">
                            <span>{row.nation}</span>
                            {gwcProjection.addLivePoints && <span>· Basis {row.basePoints}</span>}
                            {row.liveRacePoints > 0 && (
                              <span style={{ color: "var(--green)" }}>· +{row.liveRacePoints} Event</span>
                            )}
                            {compId && <span style={{ color: "var(--sport-accent)" }}>· Karriere ›</span>}
                          </div>
                        </div>
                      </div>
                      <div
                        className="lb-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div
                          style={{ cursor: compId ? "pointer" : "default" }}
                          onClick={() => {
                            if (compId) {
                              setSelectedAthlete({ competitorId: compId, name: row.name, nation: row.nation });
                            }
                          }}
                        >
                          <div className="lb-primary-val num">{row.projectedPoints}</div>
                          <div className="lb-secondary-val num">
                            {row.gapToYellow === 0 ? "Führt" : `-${row.gapToYellow}`}
                          </div>
                        </div>
                        {!isNationsCup && (
                          <MarkerControls
                            name={row.name}
                            marker={mk}
                            onToggleFavorite={toggleFavorite}
                            onSetCustomColor={setCustomColor}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredGwcRows.length === 0 && (
                <div className="muted-text center" style={{ padding: "1.5rem 1rem", fontSize: "0.82rem", display: "flex", flexDirection: "column", alignItems: "center", gap: "0.6rem" }}>
                  <span>
                    {gwcProjection.rows.length === 0
                      ? `Für ${GWC_CUP_FILTERS.find((c) => c.id === gwcCup)?.label} gibt es in Saison ${formatSeasonLabel(gwcSeason)} (${gwcGender === "m" ? "Herren" : "Damen"}) noch keine Wertung.`
                      : "Keine Einträge für diesen Suchfilter gefunden."}
                  </span>
                  {gwcProjection.rows.length === 0 && gwcSeason === defaultSeasonCode && (
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => setGwcSeason(defaultSeasonCode - 1)}
                    >
                      Vorjahressaison {formatSeasonLabel(defaultSeasonCode - 1)} öffnen
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : activeTab === "tipps" ? (
        <TippspielPanel
          sportContext="ski-jumping"
          skiPresets={eventsMeta?.presets}
          menStandings={eventsMeta?.overallWc.men}
          womenStandings={eventsMeta?.overallWc.women}
        />
      ) : activeTab === "tactics" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
            {[
              { id: "race", label: "Wettkampf-Taktik" },
              { id: "h2h", label: "Karriere Head-to-Head" },
              { id: "hills", label: "Schanzen-Datenbank" },
            ].map((sub) => (
              <button
                key={sub.id}
                type="button"
                className={`btn ${tacticsSubTab === sub.id ? "primary" : ""}`}
                onClick={() => setTacticsSubTab(sub.id as "race" | "h2h" | "hills")}
              >
                {sub.label}
              </button>
            ))}
          </div>

          {tacticsSubTab === "h2h" ? (
            <CareerHeadToHeadPanel
              menStandings={eventsMeta?.overallWc.men ?? []}
              womenStandings={eventsMeta?.overallWc.women ?? []}
              onOpenCareer={(a) => setSelectedAthlete(a)}
            />
          ) : tacticsSubTab === "hills" ? (
            <HillsDatabasePanel
              activeHillId={activeHill.id}
              onPreviewHill={(hill) => {
                setHillOverrideId(hill.id);
                if (!codex && eventsMeta?.presets.length) {
                  const match =
                    eventsMeta.presets.find((p) =>
                      p.place.toLowerCase().includes(hill.place.toLowerCase()),
                    ) ??
                    eventsMeta.presets.find((p) => p.status === "finished") ??
                    eventsMeta.presets[0];
                  if (match) {
                    setIsManualSelection(true);
                    setCodex(match.codex);
                    setSelectedRound(null);
                  }
                }
                onChangeTab("live");
              }}
            />
          ) : data ? (
            <SkiJumpingTacticsPanel
              hill={activeHill}
              rows={data.standings}
              baseToBeatM={data.currentJumper?.toBeatMeters ?? data.currentJumper?.lastDistM ?? activeHill.kPoint + 6}
              currentGate={data.currentJumper?.gate ?? data.standings[0]?.gate ?? null}
              compareBibA={compareBibA}
              compareBibB={compareBibB}
              selectedNations={favNations}
              onToggleNation={toggleNation}
              onSelectCompareA={setCompareBibA}
              onSelectCompareB={setCompareBibB}
            />
          ) : (
            <div className="panel" style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
              <div style={{ fontWeight: 700, fontSize: "0.94rem" }}>
                Wettkampf-Taktik benötigt ein geöffnetes Springen
              </div>
              <div className="muted-text" style={{ fontSize: "0.8rem" }}>
                Im Standby kannst du direkt den Karriere-Vergleich (Head-to-Head) oder die Schanzen-Datenbank nutzen – oder ein Archiv-Springen laden.
              </div>
              <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                <button type="button" className="btn primary" onClick={() => setTacticsSubTab("h2h")}>
                  Karriere Head-to-Head öffnen
                </button>
                <button type="button" className="btn" onClick={() => setTacticsSubTab("hills")}>
                  Schanzen-Datenbank
                </button>
                <button type="button" className="btn" onClick={() => setEventSheetOpen(true)}>
                  Archiv-Bewerb laden
                </button>
              </div>
            </div>
          )}
        </div>
      ) : activeTab === "ko" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
            {[
              { id: "calendar", label: "Saison-Kalender" },
              { id: "ko", label: "Tournee K.O." },
              { id: "medals", label: "WM & Olympia" },
              { id: "news", label: "News & Berichte" },
            ].map((sub) => (
              <button
                key={sub.id}
                type="button"
                className={`btn ${calendarSubTab === sub.id ? "primary" : ""}`}
                onClick={() => setCalendarSubTab(sub.id as "calendar" | "ko" | "medals" | "news")}
              >
                {sub.label}
              </button>
            ))}
          </div>

          {calendarSubTab === "calendar" ? (
            <SeasonCalendarPanel
              schedule={eventsMeta?.schedule ?? []}
              onOpenCodex={(c) => {
                selectManualCodex(c);
                onChangeTab("live");
              }}
            />
          ) : calendarSubTab === "medals" ? (
            <MedalsArchivePanel onOpenCareer={(a) => setSelectedAthlete(a)} />
          ) : calendarSubTab === "news" ? (
            <SkiNewsPanel />
          ) : data ? (
            <FourHillsKoPanel hill={activeHill} rows={data.standings} getMarker={getMarker} />
          ) : (
            <div className="panel" style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
              <div style={{ fontWeight: 700, fontSize: "0.94rem" }}>
                K.O.-Duelle benötigen ein geöffnetes Springen
              </div>
              <div className="muted-text" style={{ fontSize: "0.8rem" }}>
                Wähle ein Tournee-Springen aus dem Saison-Kalender oder Archiv, um alle 25 K.O.-Paarungen &amp; Lucky Loser zu sehen.
              </div>
              <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                <button type="button" className="btn primary" onClick={() => setCalendarSubTab("calendar")}>
                  Zum Saison-Kalender
                </button>
                <button type="button" className="btn" onClick={() => setEventSheetOpen(true)}>
                  Archiv-Bewerb laden
                </button>
              </div>
            </div>
          )}
        </div>
      ) : !eventsLoaded ? (
        <div className="panel muted-text">Prüfe laufende FIS-Live-Bewerbe…</div>
      ) : !codex ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <FavoritesHomePanel
            markers={markers}
            menStandings={eventsMeta?.overallWc.men ?? []}
            womenStandings={eventsMeta?.overallWc.women ?? []}
            onOpenCareer={(a) => setSelectedAthlete(a)}
          />
          <div
            className="panel"
            style={{
              padding: "1.6rem 1.25rem",
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
              <span className="status-badge standby">
                <span className="pulse-dot" /> Auto-Live · Standby
              </span>
              <span className="num muted-text" style={{ fontSize: "0.74rem" }}>
                Prüft automatisch alle 20 s · Stand {formatTimeDe(lastEventsCheckAt)}
              </span>
            </div>

            <div>
              <h2 style={{ fontFamily: "var(--font-display)", fontSize: "1.45rem", fontWeight: 800, margin: 0 }}>
                Aktuell läuft kein Skisprung-Bewerb
              </h2>
              <p className="muted-text" style={{ fontSize: "0.84rem", margin: "0.35rem 0 0" }}>
                Sobald ein Bewerb startet, schaltet die Ansicht automatisch auf Live um – ohne manuelles Auswählen.
              </p>
            </div>

            {upcomingPresets.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                <div className="kpi-label">Nächste geplante Bewerbe</div>
                {upcomingPresets.map((up) => (
                  <div
                    key={up.codex}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.75rem",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "9px",
                      background: "var(--bg-elev)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>{up.label}</div>
                      <div className="muted-text num" style={{ fontSize: "0.74rem", marginTop: "2px" }}>
                        {formatStartLabelDe(up.startUtc ?? null, up.date, nowMs)} · K{up.kPoint} / HS{up.hillSize}
                      </div>
                    </div>
                    <span className="pill blue num" style={{ flexShrink: 0 }}>
                      {formatCountdown(up.startUtc ?? null, nowMs)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginTop: "0.15rem" }}>
              <button
                type="button"
                className="btn primary"
                onClick={() => onChangeTab("tipps")}
              >
                Tippspiel öffnen
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setCalendarSubTab("calendar");
                  onChangeTab("ko");
                }}
              >
                Saison-Kalender
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setCalendarSubTab("news");
                  onChangeTab("ko");
                }}
              >
                News
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => onChangeTab("gwc")}
              >
                <IconTrophy size={14} /> Weltcup
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setEventSheetOpen(true)}
              >
                Archiv / Bewerb öffnen
              </button>
            </div>
          </div>
        </div>
      ) : loading && !data ? (
        <div className="panel muted-text">Lade FIS-Live-Daten…</div>
      ) : data ? (
        <>
          {/* TAB 1: LIVE BROADCAST SPLIT COCKPIT (Hill + Lower-Third LEFT | Expandable Tower RIGHT) */}
          {activeTab === "live" && (
            <div className="split-sj-cockpit">
              {/* LINKE STAGE: Schanze + Broadcast Lower-Third + Startreihenfolge */}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem", minWidth: 0 }}>
                <HillWindVisualizer
                  data={data}
                  hill={activeHill}
                  flightReconstruction={tvDelaySec === 0 ? bkStream.flightReconstruction : null}
                  streamStatus={bkStream.status}
                  streamPackets={bkStream.packetsReceived}
                />

                {/* Offizielle FIS Jury- / Ticker-Meldung (z. B. "FINAL ROUND scheduled for 17:16 CET") */}
                {data.tickerMessages.length > 0 && (
                  <div
                    className="alert-toast"
                    style={{ marginBottom: 0, borderLeftColor: "var(--yellow)" }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span className="pill yellow">Jury / Info</span>
                      <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>
                        {data.tickerMessages[0]}
                      </span>
                    </div>
                  </div>
                )}

                {/* Broadcast Lower-Third (Aktuell am Balken / Führender) */}
                {data.currentJumper && (
                  <div className="lower-third">
                    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                      <div className="traffic-light" title="Startampel">
                        <span className={`lamp red ${data.currentJumper.light === "red" ? "on" : ""}`} />
                        <span className={`lamp yellow ${data.currentJumper.light === "yellow" ? "on" : ""}`} />
                        <span className={`lamp green ${data.currentJumper.light === "green" ? "on" : ""}`} />
                      </div>
                      <div>
                        <div className="lt-stat-label">
                          {data.isLiveActive ? "Am Balken" : "Führende(r)"} · Bib #{data.currentJumper.bib ?? "—"} · {data.currentJumper.nation || "—"}
                        </div>
                        <div className="lower-third-name">{data.currentJumper.name}</div>
                      </div>
                    </div>

                    <div className="lower-third-stats">
                      {(() => {
                        const jumped = data.currentJumper.lastDistM;
                        const tb = data.currentJumper.toBeatMeters;
                        const delta =
                          jumped !== null && tb !== null ? Number((jumped - tb).toFixed(1)) : null;
                        const jumpedColor =
                          jumped === null
                            ? "var(--muted)"
                            : delta !== null && delta < 0
                              ? "#fb7185"
                              : "#fbbf24";
                        return (
                          <>
                            <div
                              style={{
                                padding: "0.24rem 0.55rem",
                                borderRadius: "7px",
                                background:
                                  jumped !== null
                                    ? delta !== null && delta < 0
                                      ? "rgba(244, 63, 94, 0.12)"
                                      : "rgba(245, 184, 46, 0.12)"
                                    : "rgba(255,255,255,0.03)",
                                border: `1px solid ${
                                  jumped !== null
                                    ? delta !== null && delta < 0
                                      ? "rgba(244, 63, 94, 0.45)"
                                      : "rgba(245, 184, 46, 0.45)"
                                    : "var(--border)"
                                }`,
                              }}
                            >
                              <div className="lt-stat-label" style={{ color: jumped !== null ? jumpedColor : undefined }}>
                                Gesprungen
                              </div>
                              <div className="lt-stat-val" style={{ color: jumpedColor, display: "flex", alignItems: "baseline", gap: "0.3rem" }}>
                                <span>{jumped !== null ? `${jumped.toFixed(1)}m` : "—"}</span>
                                {delta !== null && (
                                  <span
                                    className="num"
                                    style={{
                                      fontSize: "0.74rem",
                                      fontWeight: 800,
                                      color: delta >= 0 ? "#4ce8a1" : "#fda4af",
                                    }}
                                  >
                                    {delta >= 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}
                                  </span>
                                )}
                              </div>
                            </div>

                            {(tb !== null || data.isLiveActive) && (
                              <div
                                style={{
                                  padding: "0.24rem 0.55rem",
                                  borderRadius: "7px",
                                  background: "rgba(0, 210, 122, 0.08)",
                                  border: "1px dashed rgba(0, 210, 122, 0.48)",
                                }}
                              >
                                <div className="lt-stat-label" style={{ color: "#4ce8a1" }}>
                                  To Beat (Ziel)
                                </div>
                                <div className="lt-stat-val" style={{ color: "var(--green)" }}>
                                  {tb !== null ? `${tb.toFixed(1)}m` : "—"}
                                </div>
                              </div>
                            )}
                          </>
                        );
                      })()}
                      <div>
                        <div className="lt-stat-label">Gate</div>
                        <div className="lt-stat-val">{data.currentJumper.gate ?? "—"}</div>
                      </div>
                      <div>
                        <div className="lt-stat-label">Wind-Comp</div>
                        <div className="lt-stat-val" style={{ color: (data.currentJumper.windComp ?? 0) >= 0 ? "#ff7a73" : "var(--green)" }}>
                          {fmtNum(data.currentJumper.windComp, 1, true)}
                        </div>
                      </div>
                      <div>
                        <div className="lt-stat-label">Anlauf</div>
                        <div className="lt-stat-val">
                          {data.currentJumper.speedKmh !== null ? `${data.currentJumper.speedKmh.toFixed(1)}` : "—"}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Kompakte Startreihenfolge (nur wenn Live / Starter ausstehend) */}
                {data.nextJumpers.length > 0 && (
                  <div className="panel">
                    <div className="panel-header" style={{ marginBottom: "0.5rem" }}>
                      <h3 className="panel-title">Als Nächstes</h3>
                      <span className="pill muted num">{data.nextJumpers.length} ausstehend</span>
                    </div>
                    <div style={{ display: "flex", gap: "0.45rem", overflowX: "auto", paddingBottom: "2px" }}>
                      {data.nextJumpers.slice(0, 6).map((nj) => {
                        const mk = getMarker(nj.name);
                        const accent = mk?.color ?? (mk?.isFavorite ? "#f5b82e" : "var(--border)");
                        return (
                          <div
                            key={nj.bib}
                            style={{
                              flexShrink: 0,
                              padding: "0.42rem 0.65rem",
                              borderRadius: "8px",
                              background: "var(--bg-elev)",
                              border: `1px solid ${accent}`,
                              fontSize: "0.78rem",
                            }}
                          >
                            <span className="num muted-text" style={{ marginRight: "5px" }}>#{nj.bib}</span>
                            <strong>{nj.name}</strong>{" "}
                            <span className="num muted-text">{nj.nation}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {/* Meine Favoriten (Formkurve & WC-Stand) */}
                <FavoritesHomePanel
                  markers={markers}
                  menStandings={eventsMeta?.overallWc.men ?? []}
                  womenStandings={eventsMeta?.overallWc.women ?? []}
                  onOpenCareer={(a) => setSelectedAthlete(a)}
                />
              </div>

              {/* RECHTER TOWER: Runden-Umschalter + Rangliste / Startliste + DSQ-Grund */}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem", minWidth: 0 }}>
                {/* Runden-Umschalter (Training / Probe / Quali / DG 1 / Finale) */}
                {(data.availableRounds?.length ?? 0) > 1 && (
                  <div style={{ display: "flex", gap: "0.3rem", overflowX: "auto", paddingBottom: "2px" }}>
                    <button
                      type="button"
                      className={`btn ${selectedRound === null ? "primary" : ""}`}
                      style={{ padding: "0.24rem 0.52rem", fontSize: "0.71rem", flexShrink: 0 }}
                      onClick={() => setSelectedRound(null)}
                    >
                      Aktuell
                    </button>
                    {data.availableRounds!.map((rd) => {
                      const isSelected = selectedRound === rd.id;
                      return (
                        <button
                          key={rd.id}
                          type="button"
                          className={`btn ${isSelected ? "primary" : ""}`}
                          style={{ padding: "0.24rem 0.52rem", fontSize: "0.71rem", flexShrink: 0 }}
                          onClick={() => setSelectedRound(rd.id)}
                        >
                          {rd.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.45rem", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.38rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`btn ${towerMode === "standings" ? "primary" : ""}`}
                      style={{ padding: "0.25rem 0.55rem", fontSize: "0.74rem" }}
                      onClick={() => setTowerMode("standings")}
                    >
                      Rangliste <span className="num" style={{ opacity: 0.8 }}>{displayedStandings.length}</span>
                    </button>
                    <button
                      type="button"
                      className={`btn ${towerMode === "startlist" ? "primary" : ""}`}
                      style={{ padding: "0.25rem 0.55rem", fontSize: "0.74rem" }}
                      onClick={() => setTowerMode("startlist")}
                    >
                      Startliste <span className="num" style={{ opacity: 0.8 }}>{displayedStartlist.length}</span>
                    </button>
                    {towerMode === "standings" && top30Cut.active && (
                      <span className="pill green">
                        Top-30 Cut{top30Cut.cutPoints !== null ? ` · ${top30Cut.cutPoints.toFixed(1)}` : ""}
                      </span>
                    )}
                  </div>

                  {/* Nationen-Filter kompakt */}
                  <div style={{ display: "flex", gap: "0.25rem", alignItems: "center", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`btn ${filterOnlyFavNations ? "primary" : ""}`}
                      style={{ padding: "0.22rem 0.48rem", fontSize: "0.7rem" }}
                      onClick={() => setFilterOnlyFavNations((v) => !v)}
                      title="Auf gewählte Nationen filtern"
                    >
                      <IconFilter size={11} />
                    </button>
                    {availableNations.slice(0, 6).map((nat) => (
                      <button
                        key={nat}
                        type="button"
                        className={`btn ${favNations.includes(nat) ? "active-live" : ""}`}
                        style={{ padding: "0.2rem 0.42rem", fontSize: "0.7rem" }}
                        onClick={() => toggleNation(nat)}
                      >
                        {nat}
                      </button>
                    ))}
                  </div>
                </div>

                {towerMode === "startlist" ? (
                  <div className="lb-list">
                    {displayedStartlist.map((entry) => {
                      const mk = getMarker(entry.name);
                      const accent =
                        entry.status === "dsq"
                          ? "#ff3b30"
                          : entry.status === "current"
                            ? "#00d27a"
                            : mk?.color ?? (mk?.isFavorite ? "#f5b82e" : "rgba(255,255,255,0.14)");
                      const compId = competitorIdByName.get(normalizeAthleteKey(entry.name)) ?? null;
                      return (
                        <div
                          key={`sl-${entry.bib}-${entry.name}`}
                          className="lb-item"
                          style={{
                            background:
                              entry.status === "current"
                                ? "rgba(0, 210, 122, 0.08)"
                                : entry.status === "dsq"
                                  ? "rgba(255, 59, 48, 0.07)"
                                  : undefined,
                          }}
                        >
                          <div
                            className="lb-row"
                            style={{ cursor: compId ? "pointer" : "default" }}
                            onClick={() => {
                              if (compId) {
                                setSelectedAthlete({
                                  competitorId: compId,
                                  name: entry.name,
                                  nation: entry.nation,
                                });
                              }
                            }}
                          >
                            <div className="lb-left">
                              <span className="lb-rank num" style={{ fontSize: "0.92rem" }}>
                                #{entry.bib}
                              </span>
                              <span className="lb-color-bar" style={{ background: accent }} />
                              <div className="lb-identity">
                                <div className="lb-name-line">
                                  {mk?.isFavorite && <span style={{ color: "#f5b82e" }}>★</span>}
                                  <span>{entry.name}</span>
                                  {entry.status === "dsq" && <span className="pill red">DSQ</span>}
                                  {entry.status === "dns" && <span className="pill yellow">DNS</span>}
                                  {entry.status === "nps" && <span className="pill muted">NPS</span>}
                                  {entry.status === "current" && <span className="pill green">Am Balken</span>}
                                </div>
                                <div className="lb-sub-line num">
                                  <span>{entry.nation || "—"}</span>
                                  {entry.statusReason && (
                                    <span style={{ color: "#ff7a73" }}>· {entry.statusReason}</span>
                                  )}
                                  {entry.rank !== null && <span>· Platz {entry.rank}</span>}
                                  {compId && <span style={{ color: "var(--sport-accent)" }}>· Karriere ›</span>}
                                </div>
                              </div>
                            </div>
                            <div className="lb-right">
                              {entry.status === "jumped" ? (
                                <div>
                                  <div className="lb-primary-val num">
                                    {entry.distM !== null ? `${entry.distM.toFixed(1)}m` : "—"}
                                  </div>
                                  <div className="lb-secondary-val num">
                                    {entry.totalPts !== null ? `${entry.totalPts.toFixed(1)} Pkt.` : "Gestartet"}
                                  </div>
                                </div>
                              ) : entry.status === "upcoming" ? (
                                <span className="pill blue">Ausstehend</span>
                              ) : entry.status === "current" ? (
                                <span className="pill green">Aktiv</span>
                              ) : (
                                <span className={`pill ${entry.status === "dsq" ? "red" : entry.status === "dns" ? "yellow" : "muted"}`}>
                                  {entry.status.toUpperCase()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {displayedStartlist.length === 0 && (
                      <div className="muted-text center" style={{ padding: "1.6rem 1rem", fontSize: "0.82rem" }}>
                        Noch keine Startliste verfügbar.
                      </div>
                    )}
                  </div>
                ) : (
                <div className="lb-list">
                  {displayedStandings.map((r) => {
                    const mk = getMarker(r.name);
                    const isOpen = expandedBib === r.bib;
                    const isLockedQ = top30Cut.active && top30Cut.lockedBibs.has(r.bib);
                    const isCutRow = top30Cut.active && r.rank === 30;
                    const isFavNat = favNations.includes(r.nation);
                    const isA = r.bib === compareBibA;
                    const isB = r.bib === compareBibB;
                    const isDsq = r.status === "dsq";
                    const isDns = r.status === "dns" || r.status === "nps";
                    const accent = isDsq
                      ? "#ff3b30"
                      : mk?.color ?? (mk?.isFavorite ? "#f5b82e" : isFavNat ? "#00d4ff" : "rgba(255,255,255,0.14)");
                    const diffM = r.diff !== null ? r.diff / meterVal : null;
                    const tagVal = tagDrafts[r.name] ?? mk?.label ?? "";

                    return (
                      <div
                        key={`${r.bib}-${r.name}`}
                        className={`lb-item ${isCutRow ? "cut-line" : ""}`}
                        style={{
                          background: isDsq
                            ? "rgba(255, 59, 48, 0.08)"
                            : mk?.color
                              ? `${mk.color}12`
                              : mk?.isFavorite
                                ? "rgba(245,184,46,0.06)"
                                : undefined,
                          opacity: isDns ? 0.65 : 1,
                        }}
                      >
                        <button
                          type="button"
                          className="lb-row"
                          onClick={() => setExpandedBib(isOpen ? null : r.bib)}
                        >
                          <div className="lb-left">
                            <span
                              className={`lb-rank ${(r.rank ?? 99) <= 3 ? "top3" : ""}`}
                              style={{ color: isDsq ? "#ff7a73" : undefined }}
                            >
                              {isDsq ? "DSQ" : isDns ? r.status?.toUpperCase() : r.rank ?? "—"}
                            </span>
                            <span className="lb-color-bar" style={{ background: accent }} />
                            <div className="lb-identity">
                              <div className="lb-name-line">
                                {mk?.isFavorite && <span style={{ color: "#f5b82e" }}>★</span>}
                                <span>{r.name}</span>
                                {isDsq && <span className="pill red" style={{ padding: "0 5px", fontSize: "0.58rem" }}>DSQ</span>}
                                {r.status === "dns" && <span className="pill yellow" style={{ padding: "0 5px", fontSize: "0.58rem" }}>DNS</span>}
                                {r.status === "nps" && <span className="pill muted" style={{ padding: "0 5px", fontSize: "0.58rem" }}>NPS</span>}
                                {!isDsq && !isDns && isLockedQ && <span className="pill green" style={{ padding: "0 4px", fontSize: "0.58rem" }}>Q</span>}
                                {mk?.label && (
                                  <span style={{ fontSize: "0.62rem", fontWeight: 700, padding: "1px 5px", borderRadius: 4, background: accent, color: "#06080d" }}>
                                    {mk.label}
                                  </span>
                                )}
                              </div>
                              <div className="lb-sub-line num">
                                <span>{r.nation}</span>
                                <span>· #{r.bib}</span>
                                {r.statusReason && (
                                  <span style={{ color: "#ff7a73", fontWeight: 600 }}>· {r.statusReason}</span>
                                )}
                                {!r.statusReason && r.windMs !== null && (
                                  <span style={{ color: r.windMs > 0.1 ? "var(--green)" : r.windMs < -0.1 ? "#ff7a73" : undefined }}>
                                    · {fmtNum(r.windMs, 2, true)} m/s
                                  </span>
                                )}
                                {!r.statusReason && r.speedKmh !== null && <span>· {r.speedKmh.toFixed(1)} km/h</span>}
                              </div>
                            </div>
                          </div>

                          <div className="lb-right">
                            <div>
                              <div className="lb-primary-val num" style={{ color: isDsq ? "#ff7a73" : undefined }}>
                                {isDsq ? "Disq." : r.r2Dist ?? r.r1Dist ? `${(r.r2Dist ?? r.r1Dist)!.toFixed(1)}m` : "—"}
                              </div>
                              <div className="lb-secondary-val num">
                                <strong style={{ color: "var(--text-secondary)" }}>{fmtNum(r.totalPts, 1)}</strong>
                                {diffM !== null ? ` (${diffM.toFixed(1)}m)` : ""}
                              </div>
                            </div>
                          </div>
                        </button>

                        {/* Aufklappbarer Detail- & Marker-Drawer (perfekt auf Handy & Desktop!) */}
                        {isOpen && (
                          <div className="lb-drawer">
                            {r.statusReason && (
                              <div className="err-banner" style={{ marginBottom: 0, padding: "0.42rem 0.65rem", fontSize: "0.75rem" }}>
                                <strong>{r.status}:</strong> {r.statusReason}
                              </div>
                            )}
                            <div className="lb-drawer-grid">
                              <div className="lb-metric">
                                <div className="kpi-label">DG 1</div>
                                <div className="num" style={{ fontWeight: 700, fontSize: "0.85rem" }}>{fmtNum(r.r1Dist, 1)} m</div>
                              </div>
                              <div className="lb-metric">
                                <div className="kpi-label">DG 2</div>
                                <div className="num" style={{ fontWeight: 700, fontSize: "0.85rem" }}>{fmtNum(r.r2Dist, 1)} m</div>
                              </div>
                              <div className="lb-metric">
                                <div className="kpi-label">Noten</div>
                                <div className="num" style={{ fontWeight: 700, fontSize: "0.85rem" }}>{fmtNum(r.judgePts, 1)}</div>
                              </div>
                              <div className="lb-metric">
                                <div className="kpi-label">Gate / Comp</div>
                                <div className="num" style={{ fontWeight: 700, fontSize: "0.85rem" }}>
                                  G{r.gate ?? "—"} ({fmtNum(r.windComp, 1, true)})
                                </div>
                              </div>
                            </div>

                            {/* Favorit, Freie Farbe, Label & Direktvergleich direkt inline */}
                            <div className="lb-drawer-actions">
                              <button
                                type="button"
                                className={`btn ${mk?.isFavorite ? "active-live" : ""}`}
                                onClick={() => toggleFavorite(r.name)}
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
                                    onClick={() => setCustomColor(r.name, p.hex, tagVal)}
                                  />
                                ))}
                                <input
                                  type="color"
                                  value={mk?.color ?? "#f43f5e"}
                                  onChange={(e) => setCustomColor(r.name, e.target.value, tagVal)}
                                  title="Freie Farbe wählen"
                                  style={{ width: 24, height: 22, padding: 0, border: "1px solid var(--border-bright)", borderRadius: 4, background: "transparent", cursor: "pointer" }}
                                />
                                {mk?.color && (
                                  <button
                                    type="button"
                                    className="btn"
                                    style={{ padding: "0.18rem 0.45rem", fontSize: "0.7rem" }}
                                    onClick={() => setCustomColor(r.name, null)}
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
                                  setTagDrafts((prev) => ({ ...prev, [r.name]: v }));
                                  if (mk?.color) setCustomColor(r.name, mk.color, v);
                                }}
                                style={{ width: "118px", padding: "0.24rem 0.45rem", fontSize: "0.74rem" }}
                              />

                              <div style={{ display: "inline-flex", gap: "4px", marginLeft: "auto", flexWrap: "wrap" }}>
                                {(() => {
                                  const compId = competitorIdByName.get(normalizeAthleteKey(r.name));
                                  if (!compId) return null;
                                  return (
                                    <button
                                      type="button"
                                      className="btn"
                                      style={{ padding: "0.22rem 0.5rem", fontSize: "0.72rem" }}
                                      onClick={() =>
                                        setSelectedAthlete({
                                          competitorId: compId,
                                          name: r.name,
                                          nation: r.nation,
                                        })
                                      }
                                    >
                                      Karriere
                                    </button>
                                  );
                                })()}
                                <button
                                  type="button"
                                  className="btn"
                                  style={{
                                    padding: "0.22rem 0.5rem",
                                    fontSize: "0.72rem",
                                    background: isA ? "#00d4ff" : undefined,
                                    color: isA ? "#06080d" : undefined,
                                  }}
                                  onClick={() => {
                                    setCompareBibA(r.bib);
                                    if (compareBibB !== null) {
                                      setTacticsSubTab("race");
                                      onChangeTab("tactics");
                                    }
                                  }}
                                >
                                  Vergleich A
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
                                  onClick={() => {
                                    setCompareBibB(r.bib);
                                    if (compareBibA !== null) {
                                      setTacticsSubTab("race");
                                      onChangeTab("tactics");
                                    }
                                  }}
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

                  {displayedStandings.length === 0 && (
                    <div className="muted-text center" style={{ padding: "1.6rem 1rem", fontSize: "0.82rem" }}>
                      {data.standings.length > 0 && filterOnlyFavNations
                        ? "Keine Athleten für die gewählten Nationen."
                        : "Noch keine Sprungdaten – automatische Prüfung alle 15s."}
                    </div>
                  )}
                </div>
                )}
              </div>
            </div>
          )}
        </>
      ) : null}

      {/* =========================================================
          EVENT- & SCHANZEN-SHEET (Bottom-Sheet mobil / Slide-Over desktop)
         ========================================================= */}
      <AppSheet
        open={eventSheetOpen}
        title="Wettkampf & Schanze"
        subtitle={`${eventsMeta?.presets.length ?? 0} synchronisierte FIS-Events`}
        onClose={() => setEventSheetOpen(false)}
      >
        <button
          type="button"
          className={`sheet-list-item ${!isManualSelection ? "active" : ""}`}
          onClick={switchToAutoLive}
        >
          <div>
            <div className="kpi-label" style={{ color: "var(--sport-accent)" }}>Empfohlen · Standard</div>
            <div style={{ fontWeight: 700, fontSize: "0.9rem", marginTop: 2 }}>
              Auto-Live (automatisch bei Bewerbsstart)
            </div>
            <div className="muted-text" style={{ fontSize: "0.72rem", marginTop: 2 }}>
              {activeLivePreset
                ? `Aktiv: ${activeLivePreset.label}`
                : "Standby bis der nächste Bewerb live geht"}
            </div>
          </div>
          <span className={`pill ${activeLivePreset ? "live" : "blue"}`}>
            {activeLivePreset ? "Live" : "Auto"}
          </span>
        </button>

        {nextEv && (
          <button
            type="button"
            className="sheet-list-item"
            onClick={() => {
              if (nextEv.codex) {
                selectManualCodex(nextEv.codex);
              }
            }}
          >
            <div>
              <div className="kpi-label" style={{ color: "var(--sport-accent)" }}>Nächstes Springen</div>
              <div style={{ fontWeight: 700, fontSize: "0.9rem", marginTop: 2 }}>
                {nextEv.place} ({nextEv.country}) · {nextEv.discipline}
              </div>
              <div className="muted-text num" style={{ fontSize: "0.72rem", marginTop: 2 }}>
                {formatStartLabelDe(nextEv.startUtc, nextEv.date, nowMs)}
              </div>
            </div>
            <span className="pill blue num">{formatCountdown(nextEv.startUtc, nowMs)}</span>
          </button>
        )}

        <div>
          <div className="kpi-label" style={{ marginBottom: "0.35rem" }}>Schanzen-Architektur</div>
          <select
            value={hillOverrideId}
            onChange={(e) => setHillOverrideId(e.target.value)}
            style={{ width: "100%" }}
          >
            <option value="auto">Automatisch ({activeHill.place} · HS{activeHill.hillSize})</option>
            {SKI_JUMPING_HILLS.map((h) => (
              <option key={h.id} value={h.id}>
                {h.place} – {h.hillName} (HS{h.hillSize})
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="kpi-label" style={{ marginBottom: "0.35rem" }}>Saison-Bewerb suchen</div>
          <input
            type="text"
            placeholder="Ort suchen (z.B. Innsbruck, Wisla, Titisee…)"
            value={eventSearch}
            onChange={(e) => setEventSearch(e.target.value)}
            style={{ width: "100%", marginBottom: "0.55rem" }}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            {filteredPresets.slice(0, 40).map((p) => (
              <button
                key={p.codex}
                type="button"
                className={`sheet-list-item ${p.codex === codex ? "active" : ""}`}
                onClick={() => selectManualCodex(p.codex)}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: "0.84rem" }}>{p.label}</div>
                  <div className="muted-text num" style={{ fontSize: "0.71rem" }}>{p.date} · HS{p.hillSize}</div>
                </div>
                <span className={`pill ${p.status === "live" ? "live" : p.status === "upcoming" ? "blue" : "muted"}`}>
                  {p.status === "live" ? "Live" : p.status === "upcoming" ? "Bald" : "Archiv"}
                </span>
              </button>
            ))}
          </div>
        </div>
      </AppSheet>

      {/* FIS ATHLETEN KARRIERE-PROFIL (Saisonübergreifend + Filter WC / 4HT / WM / Olympia / Skifliegen) */}
      <AthleteCareerModal
        competitorId={selectedAthlete?.competitorId ?? null}
        fallbackName={selectedAthlete?.name}
        fallbackNation={selectedAthlete?.nation}
        onClose={() => setSelectedAthlete(null)}
      />
    </div>
  );
}
