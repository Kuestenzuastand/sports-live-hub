import type {
  CurrentJumperState,
  NextJumperItem,
  OverallWcEntry,
  SkiJumpingEventsPayload,
  SkiJumpingLivePayload,
  SkiJumpingPresetEvent,
  SkiJumpingScheduleItem,
  SkiJumpingStandingRow,
  StartLightStatus,
  WindHistoryPoint,
  WindSensorReading,
} from "../../shared/ski-jumping";
import { matchHillProfile } from "../../shared/hills";

const FIS_LIVE_BASE = "https://live.fis.novius.net";
const FIS_LIVE_FALLBACK = "https://live.fis-ski.com";
const USER_AGENT = "Mozilla/5.0 (compatible; SportsLiveHub/1.0)";

const PRESET_EVENTS: SkiJumpingPresetEvent[] = [
  {
    codex: "0010",
    label: "Titisee-Neustadt – Herren Einzel (Sa 12.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-12",
    hillSize: 142,
    kPoint: 125,
    status: "upcoming",
  },
  {
    codex: "0020",
    label: "Titisee-Neustadt – Damen Einzel (Sa 12.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-12",
    hillSize: 142,
    kPoint: 125,
    status: "upcoming",
  },
  {
    codex: "0321",
    label: "Titisee-Neustadt – Herren Team (Fr 11.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-11",
    hillSize: 142,
    kPoint: 125,
    status: "upcoming",
  },
  {
    codex: "0017",
    label: "Wisla – Damen Einzel HS134 (Archiv-Telemetrie)",
    place: "Wisla (POL)",
    date: "2026-12-04",
    hillSize: 134,
    kPoint: 120,
    status: "finished",
  },
  {
    codex: "0018",
    label: "Wisla – Damen Einzel 2 HS134 (Archiv-Telemetrie)",
    place: "Wisla (POL)",
    date: "2026-12-05",
    hillSize: 134,
    kPoint: 120,
    status: "finished",
  },
];

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&deg;/gi, "°")
    .replace(/\s+/g, " ")
    .trim();
}

function parseNumber(val: string | undefined | null): number | null {
  if (!val) return null;
  const cleaned = val.replace(/[^\d.,+-]/g, "").replace(",", ".");
  if (!cleaned || cleaned === "-" || cleaned === "+") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function formatFisName(rawHtml: string): string {
  const boldMatch = rawHtml.match(/<span[^>]*class="[^"]*bold[^"]*"[^>]*>(.*?)<\/span>/i);
  const full = stripTags(rawHtml);
  if (!boldMatch) return full;
  const surnameRaw = stripTags(boldMatch[1]);
  const rest = full.replace(surnameRaw, "").trim();
  const surname = surnameRaw
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ""))
    .join(" ");
  return rest ? `${rest} ${surname}` : surname;
}

export function buildHillWindSensors(
  avgWindMs: number | null,
  explicitSectors?: number[],
): WindSensorReading[] {
  const defs = [
    { id: 1, label: "Tisch", positionPct: 0.12 },
    { id: 2, label: "Oberhang", positionPct: 0.32 },
    { id: 3, label: "K-Punkt", positionPct: 0.52 },
    { id: 4, label: "Aufsprung", positionPct: 0.72 },
    { id: 5, label: "Auslauf", positionPct: 0.92 },
  ];

  // Wenn echte Einzelsensoren vorhanden sind, direkt nutzen; sonst aus FIS-Mittelwert ableiten
  const isEstimated = !explicitSectors || explicitSectors.length === 0;
  const base = avgWindMs ?? 0;

  return defs.map((d, idx) => {
    const val =
      !isEstimated && explicitSectors && explicitSectors[idx] !== undefined
        ? explicitSectors[idx]
        : Number(base.toFixed(2));
    const direction: WindSensorReading["direction"] =
      val > 0.12 ? "headwind" : val < -0.12 ? "tailwind" : "calm";
    return {
      ...d,
      speedMs: val,
      direction,
      isEstimated,
    };
  });
}

export function parseLiveXmlVersion(xmlText: string): {
  version: number | null;
  isLiveActive: boolean;
} {
  // Beispiel: <lt>a:3:{s:4:"live";a:4:{i:0;i:5;i:1;i:2708;i:2;s:2:"jp";i:3;i:1586;}...}</lt>
  const m = xmlText.match(/s:4:"live";a:\d+:\{i:0;i:(\d+);i:1;i:(\d+);/);
  if (!m) return { version: null, isLiveActive: false };
  const liveFlag = Number(m[1]);
  const version = Number(m[2]);
  // liveFlag 1..4 = laufender Wettkampf, 5 = beendet
  return {
    version: Number.isFinite(version) ? version : null,
    isLiveActive: liveFlag >= 1 && liveFlag <= 4,
  };
}

function extractDivByClass(html: string, classNeedle: string): { inner: string; endIndex: number } | null {
  const openRe = new RegExp(`<div[^>]*class="[^"]*${classNeedle}[^"]*"[^>]*>`, "i");
  const m = openRe.exec(html);
  if (!m) return null;
  const contentStart = m.index + m[0].length;
  let depth = 1;
  const tagRe = /<\/?div\b[^>]*>/gi;
  tagRe.lastIndex = contentStart;
  let tm: RegExpExecArray | null;
  while ((tm = tagRe.exec(html)) !== null) {
    if (tm[0].startsWith("</")) depth -= 1;
    else depth += 1;
    if (depth === 0) {
      return {
        inner: html.slice(contentStart, tm.index),
        endIndex: tm.index + tm[0].length,
      };
    }
  }
  return null;
}

export function parseResultsPdaHtml(html: string): SkiJumpingStandingRow[] {
  const rows: SkiJumpingStandingRow[] = [];
  const liMatches = html.matchAll(/<li([^>]*)>([\s\S]*?)<\/li>/gi);

  for (const m of liMatches) {
    const attrs = m[1] || "";
    const body = m[2] || "";
    if (/tableheader/i.test(attrs)) continue;

    const rankMatch = body.match(/<div[^>]*class="[^"]*col_rank[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const prevRankMatch = body.match(/<div[^>]*class="[^"]*col_previous_rank[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const bibMatch = body.match(/<div[^>]*class="[^"]*col_bib[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const nameMatch = body.match(/<span[^>]*class="[^"]*name[^"]*"[^>]*>([\s\S]*?)<\/span>\s*<\/div>/i)
      ?? body.match(/<div[^>]*class="[^"]*col_name[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const flagMatch = body.match(/<span[^>]*class="[^"]*flag-label[^"]*"[^>]*>(.*?)<\/span>/i);

    const bib = parseNumber(bibMatch ? stripTags(bibMatch[1]) : null);
    const name = nameMatch ? formatFisName(nameMatch[1]) : "";
    if (!name || bib === null) continue;

    // Round 1 Block (balanciert extrahiert wegen verschachtelter <div>-Tags)
    let r1Dist: number | null = null;
    let r1Pts: number | null = null;
    let r1Rank: number | null = null;
    const r1Block = extractDivByClass(body, "round1");
    let restAfterR1 = body;
    if (r1Block) {
      const r1Vals = [...r1Block.inner.matchAll(/<div[^>]*class="[^"]*(?:col_subpoints|col_rank_rd)[^"]*"[^>]*>([\s\S]*?)<\/div>/gi)]
        .map((x) => parseNumber(stripTags(x[1])));
      r1Dist = r1Vals[0] ?? null;
      r1Pts = r1Vals[1] ?? null;
      r1Rank = r1Vals[2] ?? null;
      restAfterR1 = body.slice(r1Block.endIndex);
    }

    // Aktueller Durchgang: Speed, Wind, WindComp, Gate, GateComp, JudgePts, DistPts, Dist, RdPts
    const subDivs = [...restAfterR1.matchAll(/<div[^>]*class="([^"]*col_subpoints[^"]*)"[^>]*>([\s\S]*?)<\/div>/gi)];
    const subValues = subDivs.map((x) => ({
      cls: x[1],
      val: parseNumber(stripTags(x[2])),
    }));

    // Total & Diff
    const totalMatch = body.match(/<div[^>]*class="[^"]*col_points(?!diff)[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const diffMatch = body.match(/<div[^>]*class="[^"]*col_pointsdiff[^"]*"[^>]*>([\s\S]*?)<\/div>/i);

    // Prüfen, ob Dist/RdPts über explizite Klassen markiert sind
    const distItem = subValues.find((x) => /col_rounddistance/i.test(x.cls));
    const rdPtsItem = subValues.find((x) => /col_roundpoints/i.test(x.cls));
    const distPtsItem = subValues.find((x) => /distance_points/i.test(x.cls));

    // Standard-Spaltenreihenfolge im FIS Live-Ticker:
    // 0: Speed, 1: Wind, 2: WindComp, 3: Gate, 4: GateComp, 5: J.Pts, 6: D.Pts, 7: Dist, 8: RdPts
    const speedKmh = subValues[0]?.val ?? null;
    const windMs = subValues[1]?.val ?? null;
    const windComp = subValues[2]?.val ?? null;
    const gate = subValues[3]?.val ?? null;
    const gateComp = subValues[4]?.val ?? null;
    const judgePts = subValues[5]?.val ?? null;
    const distPts = distPtsItem?.val ?? subValues[6]?.val ?? null;
    const curDist = distItem?.val ?? subValues[7]?.val ?? null;
    const curRdPts = rdPtsItem?.val ?? subValues[8]?.val ?? null;

    const hasRound1Block = Boolean(r1Block);

    rows.push({
      rank: parseNumber(rankMatch ? stripTags(rankMatch[1]) : null),
      prevRank: parseNumber(prevRankMatch ? stripTags(prevRankMatch[1]) : null),
      bib,
      name,
      nation: flagMatch ? stripTags(flagMatch[1]) : "",
      r1Dist: hasRound1Block ? r1Dist : curDist,
      r1Pts: hasRound1Block ? r1Pts : curRdPts,
      r1Rank: hasRound1Block ? r1Rank : parseNumber(rankMatch ? stripTags(rankMatch[1]) : null),
      r2Dist: hasRound1Block ? curDist : null,
      r2Pts: hasRound1Block ? curRdPts : null,
      speedKmh,
      windMs,
      windComp,
      gate,
      gateComp,
      judgePts,
      distPts,
      totalPts: parseNumber(totalMatch ? stripTags(totalMatch[1]) : null),
      diff: parseNumber(diffMatch ? stripTags(diffMatch[1]) : null),
    });
  }

  return rows;
}

export function parseFollowPdaHtml(html: string): CurrentJumperState | null {
  const trimmed = html.trim();
  if (!trimmed) return null;

  let light: StartLightStatus = "idle";
  if (/bib_green/i.test(trimmed)) light = "green";
  else if (/bib_yellow/i.test(trimmed)) light = "yellow";
  else if (/bib_red/i.test(trimmed)) light = "red";

  const bibMatch = trimmed.match(/<div[^>]*class="[^"]*col_bib[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const nameMatch = trimmed.match(/<div[^>]*class="[^"]*(?:col_jumper|col_name)[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const flagMatch = trimmed.match(/<span[^>]*class="[^"]*flag-label[^"]*"[^>]*>(.*?)<\/span>/i);
  const gateMatch = trimmed.match(/<div[^>]*class="[^"]*col_gate[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const toBeatMatch = trimmed.match(/<div[^>]*class="[^"]*col_tobeat[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const jumpsMatch = trimmed.match(/<div[^>]*class="[^"]*col_jumps[^"]*"[^>]*>([\s\S]*?)<\/div>/i);

  const name = nameMatch ? formatFisName(nameMatch[1]) : "";
  if (!name) return null;

  const statusText =
    light === "green"
      ? "Startfreigabe – Springer geht vom Balken"
      : light === "yellow"
        ? "Bereit auf dem Balken – Windkontrolle"
        : light === "red"
          ? "Windpause – Start verzögert"
          : "Auf dem Balken";

  return {
    bib: parseNumber(bibMatch ? stripTags(bibMatch[1]) : null),
    name,
    nation: flagMatch ? stripTags(flagMatch[1]) : "",
    light,
    gate: parseNumber(gateMatch ? stripTags(gateMatch[1]) : null),
    toBeatMeters: parseNumber(toBeatMatch ? stripTags(toBeatMatch[1]) : null),
    windMs: null,
    windComp: null,
    speedKmh: null,
    currentRank: null,
    lastDistM: parseNumber(jumpsMatch ? stripTags(jumpsMatch[1]) : null),
    statusText,
  };
}

export function parseStartlistPdaHtml(html: string): NextJumperItem[] {
  const list: NextJumperItem[] = [];
  const liMatches = html.matchAll(/<li([^>]*)>([\s\S]*?)<\/li>/gi);
  for (const m of liMatches) {
    if (/tableheader/i.test(m[1] || "")) continue;
    const body = m[2] || "";
    const bibMatch = body.match(/<div[^>]*class="[^"]*col_bib[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const nameMatch = body.match(/<div[^>]*class="[^"]*col_name[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const flagMatch = body.match(/<span[^>]*class="[^"]*flag-label[^"]*"[^>]*>(.*?)<\/span>/i);
    const bib = parseNumber(bibMatch ? stripTags(bibMatch[1]) : null);
    const name = nameMatch ? formatFisName(nameMatch[1]) : "";
    if (!name || bib === null) continue;
    list.push({
      bib,
      name,
      nation: flagMatch ? stripTags(flagMatch[1]) : "",
      currentRank: null,
      r1Points: null,
    });
  }
  return list;
}

async function fetchFisText(path: string): Promise<string> {
  for (const base of [FIS_LIVE_BASE, FIS_LIVE_FALLBACK]) {
    const url = `${base}${path}`;
    try {
      const resp = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "*/*",
        },
      });
      if (resp.ok) {
        return await resp.text();
      }
      console.warn(JSON.stringify({ level: "warn", fisUrl: url, status: resp.status }));
    } catch (err) {
      console.error(JSON.stringify({ level: "error", fisUrl: url, error: String(err) }));
    }
  }
  return "";
}

interface RawCalendarScheduleItem {
  race_id?: string;
  codex?: string | null;
  category?: string;
  place?: string;
  country?: string;
  date?: string;
  start_utc?: string | null;
  gender?: string;
  discipline?: string;
  is_qualification?: boolean;
  is_team?: boolean;
  hill_info?: string | null;
  has_results?: boolean;
}

export async function fetchSkiJumpingEvents(calendarStatusUrl: string): Promise<SkiJumpingEventsPayload> {
  let overallWc: { men: OverallWcEntry[]; women: OverallWcEntry[] } = { men: [], women: [] };
  let calendarGeneratedUtc: string | null = null;
  let schedule: SkiJumpingScheduleItem[] = [];

  try {
    const resp = await fetch(calendarStatusUrl, { headers: { "User-Agent": USER_AGENT } });
    if (resp.ok) {
      const json = (await resp.json()) as {
        generated_utc?: string;
        standings_overall_wc?: { men?: OverallWcEntry[]; women?: OverallWcEntry[] };
        schedule?: RawCalendarScheduleItem[];
      };
      calendarGeneratedUtc = json.generated_utc ?? null;
      overallWc = {
        men: json.standings_overall_wc?.men ?? [],
        women: json.standings_overall_wc?.women ?? [],
      };
      if (Array.isArray(json.schedule)) {
        schedule = json.schedule
          .filter((s) => Boolean(s.race_id && s.place && s.date))
          .map((s) => ({
            raceId: String(s.race_id),
            codex: s.codex ? String(s.codex).padStart(4, "0") : null,
            category: String(s.category ?? "WC"),
            place: String(s.place),
            country: String(s.country ?? ""),
            date: String(s.date),
            startUtc: s.start_utc ?? null,
            gender: (s.gender === "l" || s.gender === "w" ? "l" : s.gender === "a" ? "a" : "m"),
            discipline: String(s.discipline ?? "Einzel"),
            isQualification: Boolean(s.is_qualification),
            isTeam: Boolean(s.is_team),
            hillInfo: s.hill_info ?? null,
            hasResults: Boolean(s.has_results),
          }));
      }
    }
  } catch {
    // Fallback auf statische Presets
  }

  const nowMs = Date.now();
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);

  // Nächstes anstehendes Springen für den Live-Countdown bestimmen
  const nextUpcoming =
    schedule.find((s) => {
      if (s.hasResults) return false;
      if (s.startUtc) return Date.parse(s.startUtc) > nowMs - 2 * 3600_000;
      return s.date >= todayStr;
    }) ?? null;

  // Dynamische Preset-Liste aus dem gesamten Saison-Kalender (alle Events mit Codex) + Wisla-Archiv
  const presetMap = new Map<string, SkiJumpingPresetEvent>();
  for (const s of schedule) {
    if (!s.codex) continue;
    const hill = matchHillProfile(s.place);
    const gLabel = s.gender === "m" ? "Herren" : s.gender === "l" ? "Damen" : "Mixed";
    const dateDe = s.date.split("-").reverse().slice(0, 2).join(".");
    const status: SkiJumpingPresetEvent["status"] = s.hasResults ? "finished" : "upcoming";
    presetMap.set(s.codex, {
      codex: s.codex,
      label: `${s.place} – ${gLabel} ${s.discipline} (${dateDe})`,
      place: s.country ? `${s.place} (${s.country})` : s.place,
      date: s.date,
      startUtc: s.startUtc,
      gender: s.gender,
      category: s.category,
      isQualification: s.isQualification,
      hillSize: hill.hillSize,
      kPoint: hill.kPoint,
      status,
    });
  }

  // Fallback/Archiv-Presets ergänzen, falls noch nicht enthalten
  for (const p of PRESET_EVENTS) {
    if (!presetMap.has(p.codex)) {
      presetMap.set(p.codex, p);
    }
  }

  const allPresets = [...presetMap.values()];

  // Nur Events rund um heute (±2 Tage) per live.xml anpingen, um laufende Springen sofort als LIVE zu markieren
  const twoDaysMs = 2 * 86_400_000;
  const presets = await Promise.all(
    allPresets.map(async (p) => {
      if (p.status !== "upcoming") return p;
      const evMs = Date.parse(p.startUtc ?? `${p.date}T12:00:00Z`);
      if (!Number.isFinite(evMs) || Math.abs(evMs - nowMs) > twoDaysMs) return p;
      const xml = await fetchFisText(`/jp-${p.codex}/live.xml`);
      if (!xml) return p;
      const { isLiveActive } = parseLiveXmlVersion(xml);
      return isLiveActive ? { ...p, status: "live" as const } : p;
    }),
  );

  // Sortierung: LIVE ganz oben, dann anstehende chronologisch, dann beendete (neueste zuerst)
  presets.sort((a, b) => {
    const order = { live: 0, upcoming: 1, finished: 2 };
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    if (a.status === "finished") return b.date.localeCompare(a.date);
    return (a.startUtc ?? a.date).localeCompare(b.startUtc ?? b.date);
  });

  return {
    presets,
    nextUpcoming,
    schedule,
    overallWc,
    calendarGeneratedUtc,
  };
}

export async function fetchSkiJumpingLive(codexRaw: string): Promise<SkiJumpingLivePayload> {
  const codex = codexRaw.replace(/[^\d]/g, "").padStart(4, "0");
  const basePath = `/jp-${codex}`;

  const [liveXml, eventPlace, eventTitle, roundHeader, followHtml, resultsHtml, startlistHtml, msgHtml] =
    await Promise.all([
      fetchFisText(`${basePath}/live.xml`),
      fetchFisText(`${basePath}/event-place.htm`),
      fetchFisText(`${basePath}/event-title.htm`),
      fetchFisText(`${basePath}/round-header.htm`),
      fetchFisText(`${basePath}/follow-pda.htm`),
      fetchFisText(`${basePath}/results-pda-99.htm`),
      fetchFisText(`${basePath}/startlist-pda.htm`),
      fetchFisText(`${basePath}/msg-pda.htm`),
    ]);

  const { version, isLiveActive } = parseLiveXmlVersion(liveXml);
  const standings = parseResultsPdaHtml(resultsHtml);
  const startlist = parseStartlistPdaHtml(startlistHtml);
  let currentJumper = parseFollowPdaHtml(followHtml);

  const preset = PRESET_EVENTS.find((p) => p.codex === codex);
  const hsMatch = eventTitle.match(/HS\s*(\d{2,3})/i);
  const hillSize = hsMatch ? Number(hsMatch[1]) : preset?.hillSize ?? 134;
  const kPoint = preset?.kPoint ?? Math.round(hillSize * 0.89);

  // Wind-Historie aus den letzten Sprüngen (nach höchster Startnummer / zuletzt gesprungen)
  const windHistory: WindHistoryPoint[] = standings
    .filter((r) => r.windMs !== null)
    .slice(0, 12)
    .map((r) => ({
      bib: r.bib,
      name: r.name,
      nation: r.nation,
      windMs: r.windMs ?? 0,
      windComp: r.windComp ?? 0,
      distanceM: r.r2Dist ?? r.r1Dist,
    }));

  const latestWindMs = windHistory[0]?.windMs ?? null;

  // Wenn das Rennen beendet ist und kein aktiver follow-pda existiert, Führende(n) als Referenz anzeigen
  if (!currentJumper && standings.length > 0) {
    const leader = standings[0];
    currentJumper = {
      bib: leader.bib,
      name: leader.name,
      nation: leader.nation,
      light: "idle",
      gate: leader.gate,
      toBeatMeters: leader.r2Dist ?? leader.r1Dist,
      windMs: leader.windMs,
      windComp: leader.windComp,
      speedKmh: leader.speedKmh,
      currentRank: leader.rank,
      lastDistM: leader.r2Dist ?? leader.r1Dist,
      statusText: isLiveActive ? "Warte auf nächsten Springer" : "Wettkampf beendet – Führende(r)",
    };
  } else if (currentJumper && currentJumper.windMs === null) {
    currentJumper.windMs = latestWindMs;
  }

  // Nächste Springer ermitteln (die noch nicht in results sind oder laut Startliste folgen)
  const jumpedBibs = new Set(
    standings.filter((s) => (s.r2Dist ?? s.r1Dist) !== null).map((s) => s.bib),
  );
  const nextJumpers = startlist
    .filter((item) => !jumpedBibs.has(item.bib) && item.bib !== currentJumper?.bib)
    .slice(0, 60);

  const tickerMessages = msgHtml
    ? [stripTags(msgHtml)].filter(Boolean)
    : [];

  return {
    codex,
    eventPlace: stripTags(eventPlace) || preset?.place || `FIS Event jp-${codex}`,
    eventTitle: stripTags(eventTitle) || preset?.label || "FIS Ski Jumping",
    roundHeader: stripTags(roundHeader).replace(/^-\s*/, "") || (isLiveActive ? "Live" : "Ergebnis"),
    hillSize,
    kPoint,
    liveVersion: version,
    isLiveActive,
    tickerMessages,
    currentJumper,
    nextJumpers,
    windAverageMs: currentJumper?.windMs ?? latestWindMs,
    windCorridorMinMs: -1.5,
    windCorridorMaxMs: 2.0,
    windSensors: buildHillWindSensors(currentJumper?.windMs ?? latestWindMs),
    windHistory,
    standings,
    fetchedAt: new Date().toISOString(),
  };
}
