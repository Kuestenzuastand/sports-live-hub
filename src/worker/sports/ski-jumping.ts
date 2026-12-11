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
const BERKUTSCHI_BASE = "https://live.berkutschi.com";
const USER_AGENT = "Mozilla/5.0 (compatible; SportsLiveHub/1.1)";

const PRESET_EVENTS: SkiJumpingPresetEvent[] = [
  {
    codex: "0321",
    label: "Titisee-Neustadt – Herren Team HS142 (Fr 11.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-11",
    startUtc: "2026-12-11T15:10:00Z",
    gender: "m",
    hillSize: 142,
    kPoint: 125,
    status: "upcoming",
  },
  {
    codex: "0019",
    label: "Titisee-Neustadt – Damen Qualifikation HS142 (Fr 11.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-11",
    startUtc: "2026-12-11T10:45:00Z",
    gender: "l",
    isQualification: true,
    hillSize: 142,
    kPoint: 125,
    status: "finished",
  },
  {
    codex: "0009",
    label: "Titisee-Neustadt – Herren Qualifikation HS142 (Sa 12.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-12",
    startUtc: "2026-12-12T09:00:00Z",
    gender: "m",
    isQualification: true,
    hillSize: 142,
    kPoint: 125,
    status: "upcoming",
  },
  {
    codex: "0020",
    label: "Titisee-Neustadt – Damen Einzel HS142 (Sa 12.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-12",
    startUtc: "2026-12-12T12:00:00Z",
    gender: "l",
    hillSize: 142,
    kPoint: 125,
    status: "upcoming",
  },
  {
    codex: "0010",
    label: "Titisee-Neustadt – Herren Einzel HS142 (Sa 12.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-12",
    startUtc: "2026-12-12T14:40:00Z",
    gender: "m",
    hillSize: 142,
    kPoint: 125,
    status: "upcoming",
  },
  {
    codex: "0017",
    label: "Wisla – Damen Einzel HS134 (Archiv)",
    place: "Wisla (POL)",
    date: "2026-12-04",
    gender: "l",
    hillSize: 134,
    kPoint: 120,
    status: "finished",
  },
  {
    codex: "0018",
    label: "Wisla – Damen Einzel 2 HS134 (Archiv)",
    place: "Wisla (POL)",
    date: "2026-12-05",
    gender: "l",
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

function parseNumber(val: string | number | undefined | null): number | null {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (!val) return null;
  const cleaned = String(val).replace(/[^\d.,+-]/g, "").replace(",", ".");
  if (!cleaned || cleaned === "-" || cleaned === "+") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Parst sowohl Einzel-Startnummern ("42") als auch Team-Startnummern ("12-1" -> 121) */
function parseBibNumber(raw: string | number | undefined | null): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (!raw) return null;
  const s = String(raw).trim();
  const teamMatch = s.match(/^(\d+)\s*-\s*(\d+)$/);
  if (teamMatch) {
    return Number(teamMatch[1]) * 10 + Number(teamMatch[2]);
  }
  return parseNumber(s);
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

function titleCaseWordList(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ""))
    .join(" ");
}

function formatCommaName(raw: string): string {
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 2) {
    return `${parts[1]} ${titleCaseWordList(parts[0])}`;
  }
  const trimmed = raw.trim();
  // Einzelnes GROSSBUCHSTABEN-Nachnamen-Feld (z. B. "EMBACHER" -> "Embacher")
  if (trimmed && trimmed === trimmed.toUpperCase()) {
    return titleCaseWordList(trimmed);
  }
  return trimmed;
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

/**
 * Parst FIS live.xml + HTTP Last-Modified Header:
 * Beispiel: <lt>a:3:{s:4:"live";a:4:{i:0;i:5;i:1;i:1977;i:2;s:2:"jp";i:3;i:42;}...}</lt>
 * Wichtig: i:0 kann auch während laufender Springen/Durchgangspausen 5 sein – daher
 * prüfen wir zusätzlich den HTTP `Last-Modified`-Header von live.xml (<= 25 Min. alt = LIVE!).
 */
export function parseLiveXmlVersion(
  xmlText: string,
  lastModifiedMs?: number | null,
  nowMs = Date.now(),
): {
  version: number | null;
  isLiveActive: boolean;
} {
  const m = xmlText.match(/s:4:"live";a:\d+:\{i:0;i:(\d+);i:1;i:(\d+);/);
  if (!m) return { version: null, isLiveActive: false };
  const liveFlag = Number(m[1]);
  const version = Number(m[2]);

  const isLiveByFlag = liveFlag >= 1 && liveFlag <= 4;
  const isRecentlyModified =
    typeof lastModifiedMs === "number" &&
    Number.isFinite(lastModifiedMs) &&
    nowMs - lastModifiedMs >= -60_000 &&
    nowMs - lastModifiedMs <= 25 * 60_000;

  return {
    version: Number.isFinite(version) ? version : null,
    isLiveActive: isLiveByFlag || isRecentlyModified,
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
  const isTeamList = /<ul[^>]*class="[^"]*\bteam\b[^"]*"/i.test(html);
  const liMatches = html.matchAll(/<li([^>]*)>([\s\S]*?)<\/li>/gi);
  let teamIdx = 0;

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
    const totalMatch = body.match(/<div[^>]*class="[^"]*col_points(?!diff)[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const diffMatch = body.match(/<div[^>]*class="[^"]*col_pointsdiff[^"]*"[^>]*>([\s\S]*?)<\/div>/i);

    const name = nameMatch ? formatFisName(nameMatch[1]) : "";
    if (!name) continue;

    const parsedBib = parseBibNumber(bibMatch ? stripTags(bibMatch[1]) : null);
    if (parsedBib === null && !isTeamList) continue;
    teamIdx += 1;
    const bib = parsedBib ?? teamIdx;

    // Team-Gesamtzeile ohne Einzel-Telemetriespalten
    if (isTeamList && parsedBib === null) {
      rows.push({
        rank: parseNumber(rankMatch ? stripTags(rankMatch[1]) : null),
        prevRank: null,
        bib,
        name,
        nation: flagMatch ? stripTags(flagMatch[1]) : "",
        r1Dist: null,
        r1Pts: null,
        r1Rank: null,
        r2Dist: null,
        r2Pts: null,
        speedKmh: null,
        windMs: null,
        windComp: null,
        gate: null,
        gateComp: null,
        judgePts: null,
        distPts: null,
        totalPts: parseNumber(totalMatch ? stripTags(totalMatch[1]) : null),
        diff: parseNumber(diffMatch ? stripTags(diffMatch[1]) : null),
      });
      continue;
    }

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

    const subDivs = [...restAfterR1.matchAll(/<div[^>]*class="([^"]*col_subpoints[^"]*)"[^>]*>([\s\S]*?)<\/div>/gi)];
    const subValues = subDivs.map((x) => ({
      cls: x[1],
      val: parseNumber(stripTags(x[2])),
    }));

    const distItem = subValues.find((x) => /col_rounddistance/i.test(x.cls));
    const rdPtsItem = subValues.find((x) => /col_roundpoints/i.test(x.cls));
    const distPtsItem = subValues.find((x) => /distance_points/i.test(x.cls));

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
  if (/bib_green|startlight\s+green/i.test(trimmed)) light = "green";
  else if (/bib_yellow|startlight\s+yellow/i.test(trimmed)) light = "yellow";
  else if (/bib_red|startlight\s+red/i.test(trimmed)) light = "red";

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
    bib: parseBibNumber(bibMatch ? stripTags(bibMatch[1]) : null),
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
    const statusMatch = body.match(/<div[^>]*class="[^"]*col_result[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    if (statusMatch && /finished|dns|dsq/i.test(stripTags(statusMatch[1]))) continue;

    const bibMatch = body.match(/<div[^>]*class="[^"]*col_bib[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const nameMatch = body.match(/<div[^>]*class="[^"]*col_name[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const flagMatch = body.match(/<span[^>]*class="[^"]*flag-label[^"]*"[^>]*>(.*?)<\/span>/i);
    const bib = parseBibNumber(bibMatch ? stripTags(bibMatch[1]) : null);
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

async function fetchFisResource(path: string): Promise<{ text: string; lastModifiedMs: number | null }> {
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
        const lm = resp.headers.get("last-modified");
        const parsedLm = lm ? Date.parse(lm) : NaN;
        return {
          text: await resp.text(),
          lastModifiedMs: Number.isFinite(parsedLm) ? parsedLm : null,
        };
      }
    } catch {
      // Fallback auf zweiten Server
    }
  }
  return { text: "", lastModifiedMs: null };
}

async function fetchFisText(path: string): Promise<string> {
  const res = await fetchFisResource(path);
  return res.text;
}

/* =========================================================
   BERKUTSCHI LIVE JSON ADAPTER (Offizieller Live-Feed inkl. Team-Einzelwerte,
   aktuellem Springer, Wind, Gate, To-Beat dtb1 & Startliste!)
   ========================================================= */
interface BerkutschiJumperResult {
  bib?: string | number;
  name?: string;
  nation?: string;
  length1?: number | null;
  length2?: number | null;
  points1?: number | null;
  points2?: number | null;
  total?: number | null;
  speed?: string | number | null;
  final_rank?: number | null;
}

interface BerkutschiTeamRow {
  total?: number | null;
  nation?: string;
  bib?: number;
  final_rank?: number | null;
  results?: BerkutschiJumperResult[];
}

interface BerkutschiEventPayload {
  data?: {
    status?: string | null;
    available_states?: string[];
    messages?: Array<{ text?: string; timestamp?: string }>;
    startlist?: {
      runno?: string | number;
      jumpers?: Array<{
        bib?: string | number;
        lastname?: string;
        firstname?: string | null;
        nat?: string;
      }>;
    };
    current?: {
      bib?: string | number;
      lastname?: string;
      firstname?: string | null;
      nat?: string;
      gate?: number | string | null;
      gatesnumber?: string | number | null;
      gatecomp?: number | null;
      dtb1?: number | null;
      wind?: { wind?: number | null; compensation?: number | null } | null;
      speed?: { speed?: string | number | null } | null;
      length?: { length?: number | null; points?: number | null } | null;
      judgetotal?: { points?: number | null } | null;
      cumul?: { points?: number | null; rank?: number | null } | null;
    } | null;
    next?: {
      bib?: string | number;
      lastname?: string;
      firstname?: string | null;
      nat?: string;
    } | null;
    results?: Array<BerkutschiJumperResult | BerkutschiTeamRow>;
  };
  event?: {
    fiscodex?: string | number;
    team?: number;
    hill?: {
      name?: string;
      hill_size?: string | number;
      point_k?: string | number;
      location?: { name?: string; nation?: { shortname?: string } };
    };
  } | null;
}

async function fetchBerkutschiJson<T>(path: string): Promise<T | null> {
  try {
    const resp = await fetch(`${BERKUTSCHI_BASE}${path}`, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
    });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

function buildRowsFromBerkutschi(
  rawResults: Array<BerkutschiJumperResult | BerkutschiTeamRow>,
): SkiJumpingStandingRow[] {
  if (!Array.isArray(rawResults) || rawResults.length === 0) return [];

  // Prüfen ob Team-Struktur (jeder Eintrag hat `results: [...]` mit den 4 Team-Springern)
  const first = rawResults[0] as BerkutschiTeamRow;
  if (Array.isArray(first.results)) {
    const flat: SkiJumpingStandingRow[] = [];
    for (const team of rawResults as BerkutschiTeamRow[]) {
      const nat = String(team.nation ?? "").toUpperCase();
      for (const j of team.results ?? []) {
        const bib = parseBibNumber(j.bib) ?? flat.length + 1;
        const name = formatCommaName(String(j.name ?? ""));
        if (!name) continue;
        flat.push({
          rank: null,
          prevRank: null,
          bib,
          name,
          nation: nat,
          r1Dist: parseNumber(j.length1),
          r1Pts: parseNumber(j.points1 ?? j.total),
          r1Rank: null,
          r2Dist: parseNumber(j.length2),
          r2Pts: parseNumber(j.points2),
          speedKmh: parseNumber(j.speed),
          windMs: null,
          windComp: null,
          gate: null,
          gateComp: null,
          judgePts: null,
          distPts: null,
          totalPts: parseNumber(j.total),
          diff: null,
        });
      }
    }
    // Nach Einzelpunkten sortieren, damit auch bei Team-Events eine aussagekräftige Einzel-Rangliste + Team-Wertung entsteht!
    flat.sort((a, b) => (b.totalPts ?? -1) - (a.totalPts ?? -1));
    const leaderPts = flat[0]?.totalPts ?? null;
    return flat.map((row, idx) => ({
      ...row,
      rank: row.totalPts !== null ? idx + 1 : null,
      diff:
        leaderPts !== null && row.totalPts !== null
          ? Number((row.totalPts - leaderPts).toFixed(1))
          : null,
    }));
  }

  // Einzel-Struktur
  const ind: SkiJumpingStandingRow[] = [];
  for (const r of rawResults as BerkutschiJumperResult[]) {
    const bib = parseBibNumber(r.bib);
    const name = formatCommaName(String(r.name ?? ""));
    if (!name || bib === null) continue;
    ind.push({
      rank: parseNumber(r.final_rank),
      prevRank: null,
      bib,
      name,
      nation: String(r.nation ?? "").toUpperCase(),
      r1Dist: parseNumber(r.length1),
      r1Pts: parseNumber(r.points1),
      r1Rank: null,
      r2Dist: parseNumber(r.length2),
      r2Pts: parseNumber(r.points2),
      speedKmh: parseNumber(r.speed),
      windMs: null,
      windComp: null,
      gate: null,
      gateComp: null,
      judgePts: null,
      distPts: null,
      totalPts: parseNumber(r.total),
      diff: null,
    });
  }
  const leaderPts = ind[0]?.totalPts ?? null;
  return ind.map((row) => ({
    ...row,
    diff:
      leaderPts !== null && row.totalPts !== null
        ? Number((row.totalPts - leaderPts).toFixed(1))
        : null,
  }));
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

  const nextUpcoming =
    schedule.find((s) => {
      if (s.hasResults) return false;
      if (s.startUtc) return Date.parse(s.startUtc) > nowMs - 2 * 3600_000;
      return s.date >= todayStr;
    }) ?? null;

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

  for (const p of PRESET_EVENTS) {
    if (!presetMap.has(p.codex)) {
      presetMap.set(p.codex, p);
    }
  }

  const allPresets = [...presetMap.values()];

  // Nur Events im aktuellen Live-Zeitfenster (heute bzw. startUtc - 90 Min. bis +6 Std.) per live.xml als LIVE markieren,
  // damit vorab von der FIS angelegte morgige Dateien nicht fälschlich als LIVE erscheinen!
  const presets = await Promise.all(
    allPresets.map(async (p) => {
      const inLiveWindow = p.startUtc
        ? (() => {
            const startMs = Date.parse(p.startUtc);
            return Number.isFinite(startMs) && nowMs >= startMs - 90 * 60_000 && nowMs <= startMs + 6 * 3600_000;
          })()
        : p.date === todayStr;
      if (!inLiveWindow) return p;
      const xmlRes = await fetchFisResource(`/jp-${p.codex}/live.xml`);
      if (!xmlRes.text) return p;
      const { isLiveActive } = parseLiveXmlVersion(xmlRes.text, xmlRes.lastModifiedMs, nowMs);
      return isLiveActive ? { ...p, status: "live" as const } : p;
    }),
  );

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
  const codexNumStr = String(Number(codex)); // Berkutschi nutzt Codex ohne führende Nullen (z.B. "321", "19")
  const basePath = `/jp-${codex}`;

  // Parallel FIS Live + Berkutschi Live JSON laden (beide sehr leicht & schnell!)
  const [
    liveXmlRes,
    eventPlace,
    eventTitle,
    roundHeader,
    followHtml,
    resultsHtml,
    startlistHtml,
    msgHtml,
    bkEvent,
  ] = await Promise.all([
    fetchFisResource(`${basePath}/live.xml`),
    fetchFisText(`${basePath}/event-place.htm`),
    fetchFisText(`${basePath}/event-title.htm`),
    fetchFisText(`${basePath}/round-header.htm`),
    fetchFisText(`${basePath}/follow-pda.htm`),
    fetchFisText(`${basePath}/results-pda-99.htm`),
    fetchFisText(`${basePath}/startlist-pda.htm`),
    fetchFisText(`${basePath}/msg-pda.htm`),
    fetchBerkutschiJson<BerkutschiEventPayload>(`/events/${codexNumStr}.json`),
  ]);

  const { version, isLiveActive: xmlLive } = parseLiveXmlVersion(
    liveXmlRes.text,
    liveXmlRes.lastModifiedMs,
  );
  const isTeamFis = /<ul[^>]*class="[^"]*\bteam\b[^"]*"/i.test(resultsHtml);
  let standings = parseResultsPdaHtml(resultsHtml);
  const startlistFis = parseStartlistPdaHtml(startlistHtml);
  let currentJumper = parseFollowPdaHtml(followHtml);

  // Bei Team-Events (oder wenn FIS results leer sind): Einzel-Telemetrie aus Berkutschi holen!
  if (isTeamFis || standings.length === 0) {
    let bkRows = bkEvent?.data?.results ?? [];
    if (bkRows.length === 0 && bkEvent?.data?.available_states?.length) {
      // Wenn gerade Pause vor DG 2 ist (status=r2, results=[]), hole DG 1 Ergebnisse!
      const fallbackRound = bkEvent.data.available_states.includes("r1")
        ? "r1"
        : bkEvent.data.available_states[0];
      const fetched = await fetchBerkutschiJson<Array<BerkutschiJumperResult | BerkutschiTeamRow>>(
        `/events/${codexNumStr}/results.json?round=${encodeURIComponent(fallbackRound)}`,
      );
      if (fetched && fetched.length > 0) {
        bkRows = fetched;
      }
    }
    const parsedBk = buildRowsFromBerkutschi(bkRows);
    if (parsedBk.length > 0) {
      standings = parsedBk;
    }
  }

  // Aktuellen Springer aus Berkutschi ergänzen/befüllen (inkl. Wind, WindComp, Gate, Speed, To-Beat dtb1!)
  const bkCur = bkEvent?.data?.current ?? null;
  if (bkCur) {
    const bkName = [bkCur.firstname, bkCur.lastname ? formatCommaName(bkCur.lastname) : ""]
      .filter(Boolean)
      .join(" ")
      .trim();
    const bkWind = parseNumber(bkCur.wind?.wind);
    const bkWindComp = parseNumber(bkCur.wind?.compensation);
    const bkSpeed = parseNumber(bkCur.speed?.speed);
    const bkGate = parseNumber(bkCur.gate ?? bkCur.gatesnumber);
    const bkToBeat = parseNumber(bkCur.dtb1);
    const bkDist = parseNumber(bkCur.length?.length);

    if (currentJumper) {
      if (currentJumper.windMs === null) currentJumper.windMs = bkWind;
      if (currentJumper.windComp === null) currentJumper.windComp = bkWindComp;
      if (currentJumper.speedKmh === null) currentJumper.speedKmh = bkSpeed;
      if (currentJumper.gate === null) currentJumper.gate = bkGate;
      if (currentJumper.toBeatMeters === null) currentJumper.toBeatMeters = bkToBeat ?? bkDist;
      if (currentJumper.lastDistM === null) currentJumper.lastDistM = bkDist;
    } else if (bkName) {
      currentJumper = {
        bib: parseBibNumber(bkCur.bib),
        name: bkName,
        nation: String(bkCur.nat ?? "").toUpperCase(),
        light: xmlLive ? "yellow" : "idle",
        gate: bkGate,
        toBeatMeters: bkToBeat ?? bkDist,
        windMs: bkWind,
        windComp: bkWindComp,
        speedKmh: bkSpeed,
        currentRank: parseNumber(bkCur.cumul?.rank),
        lastDistM: bkDist,
        statusText: xmlLive
          ? "Live-Referenz (letzter / aktueller Springer)"
          : "Letzter gewerteter Sprung",
      };
    }
  }

  const isLiveActive = xmlLive || Boolean(followHtml.trim());

  const preset = PRESET_EVENTS.find((p) => p.codex === codex);
  const hsMatch = eventTitle.match(/HS\s*(\d{2,3})/i);
  const bkHs = parseNumber(bkEvent?.event?.hill?.hill_size);
  const bkK = parseNumber(bkEvent?.event?.hill?.point_k);
  const hillSize = hsMatch ? Number(hsMatch[1]) : bkHs ?? preset?.hillSize ?? 134;
  const kPoint = bkK ?? preset?.kPoint ?? Math.round(hillSize * 0.89);

  // Wind-Historie aus den letzten Sprüngen (FIS Standings + aktueller Berkutschi-Wind)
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

  if (windHistory.length === 0 && currentJumper && currentJumper.windMs !== null) {
    windHistory.push({
      bib: currentJumper.bib ?? 0,
      name: currentJumper.name,
      nation: currentJumper.nation,
      windMs: currentJumper.windMs,
      windComp: currentJumper.windComp ?? 0,
      distanceM: currentJumper.lastDistM,
    });
  }

  const latestWindMs = currentJumper?.windMs ?? windHistory[0]?.windMs ?? null;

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

  // Startliste für "Als Nächstes": Berkutschi Startliste (bei DG 2 / Team topaktuell!) + FIS Startliste
  const bkStartJumpers: NextJumperItem[] = (bkEvent?.data?.startlist?.jumpers ?? [])
    .filter((j) => Boolean(j.firstname && j.lastname)) // Team-Headerzeilen (firstname: null) ausfiltern
    .map((j) => ({
      bib: parseBibNumber(j.bib) ?? 0,
      name: `${j.firstname} ${formatCommaName(String(j.lastname ?? ""))}`.trim(),
      nation: String(j.nat ?? "").toUpperCase(),
      currentRank: null,
      r1Points: null,
    }));

  const jumpedBibs = new Set(
    standings
      .filter((s) => {
        const isRound2 =
          /2|final/i.test(roundHeader) || bkEvent?.data?.status === "r2";
        return isRound2 ? s.r2Dist !== null : s.r1Dist !== null;
      })
      .map((s) => s.bib),
  );

  const combinedStartlist = bkStartJumpers.length > 0 ? bkStartJumpers : startlistFis;
  const nextJumpers = combinedStartlist
    .filter((item) => !jumpedBibs.has(item.bib) && item.bib !== currentJumper?.bib)
    .slice(0, 60);

  // Ticker-Meldungen (FIS msg-pda + Berkutschi messages, z. B. "FINAL ROUND scheduled for 17:16 CET")
  const tickerSet = new Set<string>();
  const fisMsg = msgHtml ? stripTags(msgHtml) : "";
  if (fisMsg) tickerSet.add(fisMsg);
  for (const m of bkEvent?.data?.messages ?? []) {
    if (m.text) tickerSet.add(m.text.trim());
  }

  const bkPlace = bkEvent?.event?.hill?.location?.name
    ? `${bkEvent.event.hill.location.name}${bkEvent.event.hill.location.nation?.shortname ? ` (${bkEvent.event.hill.location.nation.shortname.toUpperCase()})` : ""}`
    : "";

  return {
    codex,
    eventPlace: stripTags(eventPlace) || bkPlace || preset?.place || `FIS Event jp-${codex}`,
    eventTitle: stripTags(eventTitle) || preset?.label || "FIS Ski Jumping",
    roundHeader:
      stripTags(roundHeader).replace(/^-\s*/, "") ||
      (bkEvent?.data?.status === "r2" ? "Final Round" : isLiveActive ? "Live" : "Ergebnis"),
    hillSize,
    kPoint,
    liveVersion: version,
    isLiveActive,
    tickerMessages: [...tickerSet],
    currentJumper,
    nextJumpers,
    windAverageMs: latestWindMs,
    windCorridorMinMs: -1.5,
    windCorridorMaxMs: 2.0,
    windSensors: buildHillWindSensors(latestWindMs),
    windHistory,
    standings,
    fetchedAt: new Date().toISOString(),
  };
}
