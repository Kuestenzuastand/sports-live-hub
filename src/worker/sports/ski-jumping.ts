import type {
  AthleteCareerProfile,
  AthleteCareerResult,
  ChampionshipMedalsPayload,
  CurrentJumperState,
  HillWeatherSnapshot,
  JudgeScoreItem,
  NextJumperItem,
  OverallWcEntry,
  SkiCupCode,
  SkiCupStandingsSeasonPayload,
  SkiJumpingEventsPayload,
  SkiJumpingLivePayload,
  SkiJumpingPresetEvent,
  SkiJumpingRoundOption,
  SkiJumpingScheduleItem,
  SkiJumpingStandingRow,
  SkiNewsItem,
  StartLightStatus,
  StartlistEntry,
  WindHistoryPoint,
  WindSensorReading,
} from "../../shared/ski-jumping";
import { matchHillProfile } from "../../shared/hills";

const FIS_LIVE_BASE = "https://live.fis.novius.net";
const FIS_LIVE_FALLBACK = "https://live.fis-ski.com";
const FIS_WEB_BASE = "https://www.fis-ski.com";
const BERKUTSCHI_BASE = "https://live.berkutschi.com";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const PRESET_EVENTS: SkiJumpingPresetEvent[] = [
  {
    codex: "0021",
    label: "Titisee-Neustadt – Damen Einzel HS142 (So 13.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-13",
    startUtc: "2026-12-13T12:00:00Z",
    gender: "l",
    hillSize: 142,
    kPoint: 125,
    status: "upcoming",
  },
  {
    codex: "0011",
    label: "Titisee-Neustadt – Herren Einzel HS142 (So 13.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-13",
    startUtc: "2026-12-13T14:30:00Z",
    gender: "m",
    hillSize: 142,
    kPoint: 125,
    status: "upcoming",
  },
  {
    codex: "0321",
    label: "Titisee-Neustadt – Herren Team HS142 (Fr 11.12.)",
    place: "Titisee-Neustadt (GER)",
    date: "2026-12-11",
    startUtc: "2026-12-11T15:10:00Z",
    gender: "m",
    hillSize: 142,
    kPoint: 125,
    status: "finished",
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
    status: "finished",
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
    status: "finished",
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
    status: "finished",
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

const raceCodexMemCache = new Map<string, { codex: string | null; expiresAt: number }>();

export function extractFisCodexFromHtml(html: string): string | null {
  const m =
    html.match(/"competitionCodex"\s*:\s*(\d{1,4})/i) ??
    html.match(/CODEX:\s*(\d{1,4})/i) ??
    html.match(/live\.fis(?:-ski\.com|\.novius\.net)\/jp-(\d{3,4})\//i);
  if (!m?.[1]) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  return String(num).padStart(4, "0");
}

async function resolveFisCodexFromRaceId(raceId: string): Promise<string | null> {
  const now = Date.now();
  const memHit = raceCodexMemCache.get(raceId);
  if (memHit && memHit.expiresAt > now) return memHit.codex;

  const edgeKey = new Request(`https://cache.sports-live-hub.internal/fis-codex/jp/${raceId}`);
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (cache) {
      const hit = await cache.match(edgeKey);
      if (hit) {
        const payload = (await hit.json()) as { codex?: string | null };
        const codex = payload.codex ?? null;
        raceCodexMemCache.set(raceId, { codex, expiresAt: now + 12 * 3600_000 });
        return codex;
      }
    }
  } catch {
    // Ignore edge cache errors in tests
  }

  try {
    const resp = await fetch(
      `https://www.fis-ski.com/DB/general/results.html?sectorcode=JP&raceid=${encodeURIComponent(raceId)}`,
      { headers: { "User-Agent": USER_AGENT } },
    );
    if (!resp.ok) return null;
    const html = await resp.text();
    const codex = extractFisCodexFromHtml(html);
    raceCodexMemCache.set(raceId, { codex, expiresAt: now + 12 * 3600_000 });
    try {
      const cache = (caches as unknown as { default?: Cache }).default;
      if (cache && codex) {
        await cache.put(
          edgeKey,
          new Response(JSON.stringify({ codex }), {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=43200",
            },
          }),
        );
      }
    } catch {
      // Ignore
    }
    return codex;
  } catch {
    return null;
  }
}

/**
 * Bestimmt den Basis-Status ("upcoming" | "finished") zeitbasiert und robust:
 * - Zukünftige Bewerbe (startUtc > nowMs) sind IMMER "upcoming" (auch wenn status.json vorab hasResults=true meldet).
 * - Klar vergangene Bewerbe (startUtc + 6h < nowMs oder date < todayStr) sind IMMER "finished".
 */
export function resolveBaseEventStatus(
  startUtc: string | null | undefined,
  date: string,
  hasResults: boolean,
  nowMs = Date.now(),
): "upcoming" | "finished" {
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);
  if (startUtc) {
    const startMs = Date.parse(startUtc);
    if (Number.isFinite(startMs)) {
      if (startMs > nowMs) return "upcoming";
      if (nowMs > startMs + 6 * 3600_000) return "finished";
      return hasResults ? "finished" : "upcoming";
    }
  }
  if (date > todayStr) return "upcoming";
  if (date < todayStr) return "finished";
  return hasResults ? "finished" : "upcoming";
}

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

    const rawBodyText = stripTags(body);
    let rowStatus: "ok" | "dsq" | "dns" | "nps" = "ok";
    let statusReason: string | null = null;
    const reasonDivMatch = body.match(
      /<div[^>]*class="[^"]*(?:col_reason|col_dsq|col_remark|col_info|col_comment)[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    );
    const explicitReason = reasonDivMatch ? stripTags(reasonDivMatch[1]) : "";
    if (/\b(DSQ|DQ)\b/i.test(rawBodyText)) {
      rowStatus = "dsq";
      const sceMatch = rawBodyText.match(
        /\b((?:SCE|ICR)\s*\d[\w\s().,/-]{0,36}|(?:suit|ski|binding|boot|weight|equipment|anzug)[\w\s().,/-]{0,30})/i,
      );
      statusReason = explicitReason || sceMatch?.[1]?.trim() || "Disqualifiziert";
    } else if (/\bDNS\b/i.test(rawBodyText)) {
      rowStatus = "dns";
      statusReason = explicitReason || "Nicht gestartet";
    } else if (/\bNPS\b/i.test(rawBodyText)) {
      rowStatus = "nps";
      statusReason = explicitReason || "Keine Startberechtigung";
    }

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
      status: rowStatus,
      statusReason,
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

  // 1. Echten aktuellen Springer aus <div class="currentcontent" id="currentresult"> extrahieren
  //    (Header-Zeile <ul class="currentheader"> mit "Bib"/"Name" und "Next"-Zeile überspringen!)
  let activeChunk = trimmed;
  const currentBlock = extractDivByClass(trimmed, "currentcontent");
  if (currentBlock) {
    const liList = [...currentBlock.inner.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => m[1]);
    // Der aktuelle Springer trägt das Skispringer-SVG in col_next (nicht "Next" und nicht "To beat")
    const currentLi =
      liList.find((li) => /col_athlete/i.test(li) && /<svg/i.test(li)) ??
      liList.find((li) => /col_athlete/i.test(li) && !/<div[^>]*class="[^"]*col_next[^"]*"[^>]*>\s*Next\s*<\/div>/i.test(li)) ??
      liList.find((li) => /col_athlete/i.test(li));
    if (currentLi) {
      activeChunk = currentLi;
    }
  }

  const bibMatch = activeChunk.match(/<div[^>]*class="[^"]*col_bib[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const nameMatch =
    activeChunk.match(/<div[^>]*class="[^"]*(?:col_jumper|col_name)[^"]*"[^>]*>([\s\S]*?)<\/div>/i) ??
    activeChunk.match(/<span[^>]*class="[^"]*name[^"]*"[^>]*>([\s\S]*?)<\/span>\s*<\/div>/i);
  const flagMatch = activeChunk.match(/<span[^>]*class="[^"]*flag-label[^"]*"[^>]*>(.*?)<\/span>/i);

  const name = nameMatch ? formatFisName(nameMatch[1]) : "";
  if (!name || /^(name|jumper|athlete|team)$/i.test(name)) return null;

  // 2. To-Beat & Gate aus dem gesamten follow-pda Block lesen (Header "Gate" überspringen!)
  const toBeatMatch = trimmed.match(/<div[^>]*class="[^"]*col_tobeat[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const jumpsMatch = activeChunk.match(/<div[^>]*class="[^"]*(?:col_rounddistance|col_jumps)[^"]*"[^>]*>([\s\S]*?)<\/div>/i);

  // 3. Live-Telemetrie (Speed, Wind, Gate, W./G. Comp, Dist) aus dem ersten "subresult"-Block extrahieren
  let speedKmh: number | null = null;
  let windMs: number | null = null;
  let gate: number | null = null;
  let windComp: number | null = null;
  let subDist: number | null = null;

  const subResultBlock = extractDivByClass(trimmed, "subresult");
  if (subResultBlock) {
    const subVals = [...subResultBlock.inner.matchAll(/<div[^>]*class="[^"]*col_subpoints[^"]*"[^>]*>([\s\S]*?)<\/div>/gi)]
      .map((m) => stripTags(m[1]));
    if (subVals.length >= 4) {
      speedKmh = parseNumber(subVals[0]);
      windMs = parseNumber(subVals[1]);
      gate = parseNumber(subVals[2]);
      // Format z. B. "7.0/0.0" -> erster Wert ist Wind-Comp
      const compParts = subVals[3].split("/");
      windComp = parseNumber(compParts[0]);
      subDist = parseNumber(subVals[4]);
    }
  }

  if (gate === null) {
    // Fallback für einfachere follow-pda Layouts (ohne Header-Span)
    const gateMatches = [...trimmed.matchAll(/<div[^>]*class="[^"]*col_gate[^"]*"[^>]*>([\s\S]*?)<\/div>/gi)];
    for (const gm of gateMatches) {
      const g = parseNumber(stripTags(gm[1]));
      if (g !== null) {
        gate = g;
        break;
      }
    }
  }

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
    gate,
    toBeatMeters: parseNumber(toBeatMatch ? stripTags(toBeatMatch[1]) : null),
    windMs,
    windComp,
    speedKmh,
    currentRank: null,
    lastDistM: subDist ?? parseNumber(jumpsMatch ? stripTags(jumpsMatch[1]) : null),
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
  dns?: boolean;
  dq?: boolean;
  nps?: boolean;
  dq_reason?: string | null;
  comment?: string | null;
  gatesnumber?: string | number | null;
  gatecomp?: number | null;
  wind?: { wind?: number | null; compensation?: number | null } | null;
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
    light?: string | null;
    available_states?: string[];
    messages?: Array<{ text?: string; timestamp?: string }>;
    raceinfo?: {
      judges?: Record<string, { nation?: string }>;
    };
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
      judge?: Record<
        string,
        { order?: number | string; rate?: number | string; discard?: boolean }
      > | null;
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
      location?: {
        name?: string;
        lat?: string | number | null;
        lng?: string | number | null;
        nation?: { shortname?: string };
      };
    };
  } | null;
}

const HILL_COORDS_FALLBACK: Array<{ match: string; lat: number; lng: number }> = [
  { match: "titisee", lat: 47.9042, lng: 8.2179 },
  { match: "innsbruck", lat: 47.2489, lng: 11.3994 },
  { match: "garmisch", lat: 47.4822, lng: 11.1178 },
  { match: "oberstdorf", lat: 47.4056, lng: 10.2928 },
  { match: "bischofshofen", lat: 47.4167, lng: 13.2089 },
  { match: "wisla", lat: 49.6431, lng: 18.8964 },
  { match: "zakopane", lat: 49.2797, lng: 19.9647 },
  { match: "planica", lat: 46.4767, lng: 13.7219 },
  { match: "vikersund", lat: 59.9369, lng: 10.0061 },
  { match: "oslo", lat: 59.9639, lng: 10.6672 },
  { match: "lillehammer", lat: 61.1244, lng: 10.4864 },
  { match: "ruka", lat: 66.1667, lng: 29.15 },
  { match: "lahti", lat: 60.9833, lng: 25.6333 },
  { match: "engelberg", lat: 46.8147, lng: 8.4072 },
  { match: "willingen", lat: 51.2756, lng: 8.6108 },
  { match: "klingenthal", lat: 50.3711, lng: 12.4872 },
  { match: "sapporo", lat: 43.0644, lng: 141.2869 },
  { match: "predazzo", lat: 46.3292, lng: 11.6069 },
  { match: "kulm", lat: 47.5422, lng: 14.0003 },
];

function wmoWeatherLabel(code: number): string {
  if (code === 0) return "Klar";
  if (code <= 2) return "Leicht bewölkt";
  if (code === 3) return "Bedeckt";
  if (code === 45 || code === 48) return "Nebel";
  if (code >= 51 && code <= 57) return "Nieselregen";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "Regen";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "Schneefall";
  if (code >= 95) return "Gewitter";
  return "Wechselhaft";
}

function resolveHillCoords(
  placeName: string,
  bkLat?: string | number | null,
  bkLng?: string | number | null,
): { lat: number; lng: number } | null {
  const lat = parseNumber(bkLat);
  const lng = parseNumber(bkLng);
  if (lat !== null && lng !== null && Math.abs(lat) > 0.1) {
    return { lat, lng };
  }
  const lower = placeName.toLowerCase();
  const hit = HILL_COORDS_FALLBACK.find((h) => lower.includes(h.match));
  return hit ? { lat: hit.lat, lng: hit.lng } : null;
}

const weatherMemCache = new Map<string, { data: HillWeatherSnapshot; expiresAt: number }>();

async function fetchHillWeather(
  lat: number,
  lng: number,
): Promise<HillWeatherSnapshot | null> {
  const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const mem = weatherMemCache.get(cacheKey);
  if (mem && Date.now() < mem.expiresAt) return mem.data;

  const edgeKey = `https://cache.sports-live-hub.internal/weather/${cacheKey}`;
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (cache) {
      const hit = await cache.match(edgeKey);
      if (hit) {
        const parsed = (await hit.json()) as HillWeatherSnapshot;
        weatherMemCache.set(cacheKey, { data: parsed, expiresAt: Date.now() + 600_000 });
        return parsed;
      }
    }
  } catch {
    // Ignore edge cache errors in tests
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m&wind_speed_unit=ms`;
    const resp = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        precipitation?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        wind_gusts_10m?: number;
        wind_direction_10m?: number;
      };
    };
    const c = json.current;
    if (!c || typeof c.temperature_2m !== "number") return null;
    const code = Number(c.weather_code ?? 0);
    const snap: HillWeatherSnapshot = {
      temperatureC: Number(c.temperature_2m.toFixed(1)),
      humidityPct: Math.round(Number(c.relative_humidity_2m ?? 0)),
      windSpeedMs: Number(Number(c.wind_speed_10m ?? 0).toFixed(1)),
      windGustsMs: Number(Number(c.wind_gusts_10m ?? 0).toFixed(1)),
      windDirectionDeg: Math.round(Number(c.wind_direction_10m ?? 0)),
      precipitationMm: Number(Number(c.precipitation ?? 0).toFixed(1)),
      weatherCode: code,
      conditionLabel: wmoWeatherLabel(code),
    };
    weatherMemCache.set(cacheKey, { data: snap, expiresAt: Date.now() + 600_000 });
    try {
      const cache = (caches as unknown as { default?: Cache }).default;
      if (cache) {
        await cache.put(
          edgeKey,
          new Response(JSON.stringify(snap), {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=600",
            },
          }),
        );
      }
    } catch {
      // Ignore
    }
    return snap;
  } catch {
    return null;
  }
}

export function extractJudgeScores(
  rawJudge: Record<
    string,
    { order?: number | string; rate?: number | string; discard?: boolean }
  > | null | undefined,
  judgeMeta?: Record<string, { nation?: string }>,
): JudgeScoreItem[] {
  if (!rawJudge || typeof rawJudge !== "object") return [];
  const byOrder = new Map<number, JudgeScoreItem>();
  for (const [key, entry] of Object.entries(rawJudge)) {
    if (!entry) continue;
    const order = Number(entry.order ?? key);
    const score = parseNumber(entry.rate);
    if (!Number.isFinite(order) || order < 1 || order > 5 || score === null) continue;
    const nation = String(judgeMeta?.[String(order)]?.nation ?? "").toUpperCase();
    byOrder.set(order, {
      order,
      nation,
      score,
      discarded: Boolean(entry.discard),
    });
  }
  return [...byOrder.values()].sort((a, b) => a.order - b.order);
}

function parseBerkutschiLight(raw: string | null | undefined): StartLightStatus | null {
  if (!raw) return null;
  const s = raw.toLowerCase();
  if (s.includes("green")) return "green";
  if (s.includes("yellow")) return "yellow";
  if (s.includes("red")) return "red";
  return null;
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

function resolveBkStatus(j: BerkutschiJumperResult): {
  status: "ok" | "dsq" | "dns" | "nps";
  statusReason: string | null;
} {
  if (j.dq) {
    return {
      status: "dsq",
      statusReason: (j.dq_reason || j.comment || "Disqualifiziert (FIS-Kontrolle)").trim(),
    };
  }
  if (j.dns) {
    return { status: "dns", statusReason: "Nicht gestartet (DNS)" };
  }
  if (j.nps) {
    return { status: "nps", statusReason: "Keine Startberechtigung (NPS)" };
  }
  return { status: "ok", statusReason: null };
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
        const st = resolveBkStatus(j);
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
          windMs: parseNumber(j.wind?.wind),
          windComp: parseNumber(j.wind?.compensation),
          gate: parseNumber(j.gatesnumber),
          gateComp: parseNumber(j.gatecomp),
          judgePts: null,
          distPts: null,
          totalPts: parseNumber(j.total),
          diff: null,
          status: st.status,
          statusReason: st.statusReason,
        });
      }
    }
    flat.sort((a, b) => (b.totalPts ?? -1) - (a.totalPts ?? -1));
    const leaderPts = flat[0]?.totalPts ?? null;
    return flat.map((row, idx) => ({
      ...row,
      rank: row.status === "ok" && row.totalPts !== null ? idx + 1 : null,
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
    const st = resolveBkStatus(r);
    ind.push({
      rank: st.status === "ok" ? parseNumber(r.final_rank) : null,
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
      windMs: parseNumber(r.wind?.wind),
      windComp: parseNumber(r.wind?.compensation),
      gate: parseNumber(r.gatesnumber),
      gateComp: parseNumber(r.gatecomp),
      judgePts: null,
      distPts: null,
      totalPts: parseNumber(r.total),
      diff: null,
      status: st.status,
      statusReason: st.statusReason,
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
    // raw.githubusercontent.com aktualisiert sofort nach Git-Push (kein 10-Min-GitHub-Pages-Delay),
    // fallback auf calendarStatusUrl (GitHub Pages)
    const ghPagesMatch = calendarStatusUrl.match(/^https:\/\/([^.]+)\.github\.io\/([^/]+)\/(.+)$/i);
    const statusUrls = ghPagesMatch
      ? [
          `https://raw.githubusercontent.com/${ghPagesMatch[1]}/${ghPagesMatch[2]}/main/docs/${ghPagesMatch[3]}`,
          calendarStatusUrl,
        ]
      : [calendarStatusUrl];

    let resp: Response | null = null;
    for (const u of statusUrls) {
      try {
        const r = await fetch(u, {
          headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
          cf: { cacheTtlByStatus: { "200-299": 60, "400-599": 0 } },
        } as RequestInit);
        if (r.ok) {
          resp = r;
          break;
        }
      } catch {
        // try next
      }
    }
    if (resp && resp.ok) {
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

  // Für nahe Bewerbe (heute ± 2 Tage), bei denen status.json noch keinen Codex liefert,
  // den offiziellen FIS-Codex on-the-fly aus der FIS-Ergebnisseite auflösen (12h Edge-Cache).
  const nearMissingCodex = schedule.filter((s) => {
    if (s.codex || !s.raceId) return false;
    if (s.startUtc) {
      const startMs = Date.parse(s.startUtc);
      if (Number.isFinite(startMs)) {
        return startMs >= nowMs - 18 * 3600_000 && startMs <= nowMs + 72 * 3600_000;
      }
    }
    return s.date >= todayStr && s.date <= new Date(nowMs + 48 * 3600_000).toISOString().slice(0, 10);
  });

  if (nearMissingCodex.length > 0) {
    await Promise.all(
      nearMissingCodex.slice(0, 8).map(async (item) => {
        const resolved = await resolveFisCodexFromRaceId(item.raceId);
        if (resolved) item.codex = resolved;
      }),
    );
  }

  // Zukünftige Bewerbe (startUtc > nowMs) dürfen nie durch false-positive hasResults übersprungen werden!
  for (const s of schedule) {
    if (s.startUtc) {
      const startMs = Date.parse(s.startUtc);
      if (Number.isFinite(startMs) && startMs > nowMs) {
        s.hasResults = false;
      }
    } else if (s.date > todayStr) {
      s.hasResults = false;
    }
  }

  const presetMap = new Map<string, SkiJumpingPresetEvent>();
  for (const s of schedule) {
    if (!s.codex) continue;
    const hill = matchHillProfile(s.place);
    const gLabel = s.gender === "m" ? "Herren" : s.gender === "l" ? "Damen" : "Mixed";
    const dateDe = s.date.split("-").reverse().slice(0, 2).join(".");
    const status = resolveBaseEventStatus(s.startUtc, s.date, s.hasResults, nowMs);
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
      presetMap.set(p.codex, {
        ...p,
        status: resolveBaseEventStatus(p.startUtc, p.date, p.status === "finished", nowMs),
      });
    }
  }

  const allPresets = [...presetMap.values()];

  // Nur Events im aktuellen Live-Zeitfenster (heute bzw. startUtc - 90 Min. bis +6 Std.) per live.xml, follow-pda & Berkutschi als LIVE prüfen!
  const presets = await Promise.all(
    allPresets.map(async (p) => {
      const startMs = p.startUtc ? Date.parse(p.startUtc) : NaN;
      const hasStart = Number.isFinite(startMs);
      const inLiveWindow = hasStart
        ? nowMs >= startMs - 90 * 60_000 && nowMs <= startMs + 6 * 3600_000
        : p.date === todayStr;
      if (!inLiveWindow) return p;

      const [xmlRes, followHtml, bk] = await Promise.all([
        fetchFisResource(`/jp-${p.codex}/live.xml`),
        fetchFisText(`/jp-${p.codex}/follow-pda.htm`),
        fetchBerkutschiJson<BerkutschiEventPayload>(`/events/${Number(p.codex)}.json`),
      ]);

      const xmlActive = xmlRes.text
        ? parseLiveXmlVersion(xmlRes.text, xmlRes.lastModifiedMs, nowMs).isLiveActive
        : false;
      const followActive = Boolean(followHtml.trim() && parseFollowPdaHtml(followHtml));
      const bkLight = parseBerkutschiLight(bk?.data?.light);
      const bkNextActive = Boolean(bk?.data?.next?.lastname);

      if (xmlActive || followActive || bkNextActive || Boolean(bkLight)) {
        return { ...p, status: "live" as const };
      }

      if (xmlRes.text && hasStart && nowMs > startMs + 45 * 60_000) {
        return { ...p, status: "finished" as const };
      }
      return p;
    }),
  );

  const liveCodices = new Set(presets.filter((p) => p.status === "live").map((p) => p.codex));
  const finishedCodices = new Set(presets.filter((p) => p.status === "finished").map((p) => p.codex));

  const nextUpcoming =
    schedule.find((s) => {
      if (s.codex && (liveCodices.has(s.codex) || finishedCodices.has(s.codex))) return false;
      if (s.startUtc) {
        const startMs = Date.parse(s.startUtc);
        if (Number.isFinite(startMs)) {
          if (startMs > nowMs) return true;
          return !s.hasResults && startMs > nowMs - 45 * 60_000;
        }
      }
      return !s.hasResults && s.date >= todayStr;
    }) ?? null;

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
    overallWc: await resolveFullOverallWc(overallWc),
    calendarGeneratedUtc,
  };
}

function getCurrentFisSeasonCode(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  return month >= 7 ? year + 1 : year;
}

function titleCaseWord(w: string): string {
  return w
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

function isAllCapsToken(part: string): boolean {
  return part.length >= 2 && part === part.toUpperCase() && /\p{L}/u.test(part);
}

function formatFisUpperSurname(raw: string): string {
  const cleaned = stripTags(raw).trim();
  if (!cleaned) return "";
  const parts = cleaned.split(/\s+/);

  // Fall 1: "EMBACHER Stephan" / "DE CRIGNIS Alessio" (Nachname in Großbuchstaben am Anfang)
  const leadingUpper: string[] = [];
  let idx = 0;
  while (idx < parts.length && isAllCapsToken(parts[idx])) {
    leadingUpper.push(parts[idx]);
    idx += 1;
  }
  if (leadingUpper.length > 0 && idx < parts.length) {
    return `${parts.slice(idx).join(" ")} ${titleCaseWord(leadingUpper.join(" "))}`.trim();
  }

  // Fall 2: "Ryoyu KOBAYASHI" (Vorname zuerst, Nachname in Großbuchstaben am Ende – z.B. in athlete-biography.html)
  return parts.map((p) => (isAllCapsToken(p) ? titleCaseWord(p) : p)).join(" ");
}

/**
 * Parst die vollständige FIS-Weltcup-Gesamtwertung aus `cup-standings.html`
 * inkl. `competitorId` für den klickbaren Karriere-Steckbrief.
 */
export function parseFisCupStandingsHtml(html: string): OverallWcEntry[] {
  const entries: OverallWcEntry[] = [];
  const seen = new Set<string>();
  const rowRe =
    /<a[^>]*class="[^"]*table-row[^"]*"[^>]*href="[^"]*competitorid=(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;

  for (const m of rowRe[Symbol.matchAll](html)) {
    const competitorId = m[1];
    const body = m[2];
    if (!competitorId || seen.has(competitorId)) continue;

    const nameMatch = body.match(
      /<div[^>]*class="[^"]*justify-left\s+bold[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    );
    const nationMatch = body.match(
      /<span[^>]*class="[^"]*country__name-short[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
    );
    const numCells = [
      ...body.matchAll(/<div[^>]*class="[^"]*justify-right\s+bold[^"]*"[^>]*>([\s\S]*?)<\/div>/gi),
    ]
      .map((x) => parseNumber(stripTags(x[1])))
      .filter((n): n is number => n !== null);

    const name = nameMatch ? formatFisUpperSurname(nameMatch[1]) : "";
    const nation = nationMatch ? stripTags(nationMatch[1]).toUpperCase() : "";
    const rank = numCells[0] ?? null;
    const points = numCells[1] ?? null;

    if (!name || rank === null || points === null) continue;
    seen.add(competitorId);
    entries.push({
      rank: Math.round(rank),
      name,
      nation,
      points: Math.round(points),
      competitorId,
    });
  }

  entries.sort((a, b) => a.rank - b.rank || b.points - a.points || a.name.localeCompare(b.name));
  return entries;
}

const fullWcMemCache = new Map<string, { data: OverallWcEntry[]; expiresAt: number }>();

export async function fetchFullOverallWorldCup(
  gender: "m" | "l",
  seasonCode = getCurrentFisSeasonCode(),
): Promise<OverallWcEntry[]> {
  const gCode = gender === "l" ? "W" : "M";
  const cacheKey = `wc-${seasonCode}-${gCode}`;
  const now = Date.now();
  const mem = fullWcMemCache.get(cacheKey);
  if (mem && mem.expiresAt > now) return mem.data;

  const edgeKey = new Request(`https://cache.sports-live-hub.internal/fis-standings/${cacheKey}`);
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (cache) {
      const hit = await cache.match(edgeKey);
      if (hit) {
        const parsed = (await hit.json()) as OverallWcEntry[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          fullWcMemCache.set(cacheKey, { data: parsed, expiresAt: now + 900_000 });
          return parsed;
        }
      }
    }
  } catch {
    // Ignore edge cache errors in tests
  }

  try {
    const url = `${FIS_WEB_BASE}/DB/ski-jumping/cup-standings.html?sectorcode=JP&seasoncode=${seasonCode}&cupcode=WC&disciplinecode=ALL&gendercode=${gCode}`;
    const resp = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9,de;q=0.8",
      },
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const parsed = parseFisCupStandingsHtml(html);
    if (parsed.length > 0) {
      fullWcMemCache.set(cacheKey, { data: parsed, expiresAt: now + 900_000 });
      try {
        const cache = (caches as unknown as { default?: Cache }).default;
        if (cache) {
          await cache.put(
            edgeKey,
            new Response(JSON.stringify(parsed), {
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": "public, max-age=900",
              },
            }),
          );
        }
      } catch {
        // Ignore
      }
    }
    return parsed;
  } catch {
    return [];
  }
}

const seasonCupsMemCache = new Map<string, { data: SkiCupStandingsSeasonPayload; expiresAt: number }>();

export async function fetchSeasonCupStandings(
  seasonCodeRaw: number | undefined,
  calendarStatusUrl: string,
): Promise<SkiCupStandingsSeasonPayload> {
  const currentSeason = getCurrentFisSeasonCode();
  const seasonCode =
    seasonCodeRaw && Number.isFinite(seasonCodeRaw) && seasonCodeRaw >= 2000 && seasonCodeRaw <= 2035
      ? Math.round(seasonCodeRaw)
      : currentSeason;

  const cacheKey = `season-cups-${seasonCode}`;
  const now = Date.now();
  const mem = seasonCupsMemCache.get(cacheKey);
  if (mem && mem.expiresAt > now) return mem.data;

  const baseDir = calendarStatusUrl.replace(/\/[^/]*$/, "");
  const ghPagesMatch = baseDir.match(/^https:\/\/([^.]+)\.github\.io\/([^/]+)/i);
  const rawBase = ghPagesMatch
    ? `https://raw.githubusercontent.com/${ghPagesMatch[1]}/${ghPagesMatch[2]}/main/docs`
    : null;

  const fetchJsonWithFallback = async <T,>(relPath: string): Promise<T | null> => {
    const urls = [`${baseDir}/${relPath}`];
    if (rawBase) urls.push(`${rawBase}/${relPath}`);
    for (const u of urls) {
      try {
        const resp = await fetch(u, {
          headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
          cf: { cacheTtlByStatus: { "200-299": 900, "400-599": 0 } },
        } as RequestInit);
        if (resp.ok) {
          return (await resp.json()) as T;
        }
      } catch {
        // try next
      }
    }
    return null;
  };

  const [indexJson, seasonJson] = await Promise.all([
    fetchJsonWithFallback<{ seasons?: number[] }>("standings/index.json"),
    fetchJsonWithFallback<{
      seasonCode: number;
      seasonLabel: string;
      cups: {
        m: Partial<Record<SkiCupCode, OverallWcEntry[]>>;
        l: Partial<Record<SkiCupCode, OverallWcEntry[]>>;
      };
      fetchedAt: string;
    }>(`standings/${seasonCode}.json`),
  ]);

  const availableSeasons =
    indexJson?.seasons && indexJson.seasons.length > 0
      ? indexJson.seasons
      : Array.from({ length: 10 }, (_, i) => currentSeason - i);

  if (seasonJson && seasonJson.cups) {
    const payload: SkiCupStandingsSeasonPayload = {
      seasonCode: seasonJson.seasonCode ?? seasonCode,
      seasonLabel: seasonJson.seasonLabel ?? `${seasonCode - 1}/${String(seasonCode).slice(-2)}`,
      availableSeasons,
      cups: seasonJson.cups,
      fetchedAt: seasonJson.fetchedAt ?? new Date().toISOString(),
    };
    const ttl = seasonCode < currentSeason ? 3600_000 : 600_000;
    seasonCupsMemCache.set(cacheKey, { data: payload, expiresAt: now + ttl });
    return payload;
  }

  // Fallback: aktueller Gesamtweltcup über FIS direkt (falls Saison nicht im CDN)
  const [menWc, womenWc] = await Promise.all([
    fetchFullOverallWorldCup("m", seasonCode),
    fetchFullOverallWorldCup("l", seasonCode),
  ]);
  return {
    seasonCode,
    seasonLabel: `${seasonCode - 1}/${String(seasonCode).slice(-2)}`,
    availableSeasons,
    cups: {
      m: menWc.length > 0 ? { WC: menWc } : {},
      l: womenWc.length > 0 ? { WC: womenWc } : {},
    },
    fetchedAt: new Date().toISOString(),
  };
}

async function resolveFullOverallWc(fallback: {
  men: OverallWcEntry[];
  women: OverallWcEntry[];
}): Promise<{ men: OverallWcEntry[]; women: OverallWcEntry[] }> {
  const hasFullFallbackMen = fallback.men.length > 15 && fallback.men.some((e) => Boolean(e.competitorId));
  const hasFullFallbackWomen = fallback.women.length > 15 && fallback.women.some((e) => Boolean(e.competitorId));
  if (hasFullFallbackMen && hasFullFallbackWomen) {
    return fallback;
  }
  const [menFull, womenFull] = await Promise.all([
    hasFullFallbackMen ? Promise.resolve(fallback.men) : fetchFullOverallWorldCup("m"),
    hasFullFallbackWomen ? Promise.resolve(fallback.women) : fetchFullOverallWorldCup("l"),
  ]);
  return {
    men: menFull.length > 0 ? menFull : fallback.men,
    women: womenFull.length > 0 ? womenFull : fallback.women,
  };
}

function parseFisDateToIsoAndSeason(rawDate: string): {
  iso: string;
  seasonCode: number;
  season: string;
  month: number;
  day: number;
} | null {
  const m = rawDate.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (!Number.isFinite(day) || !Number.isFinite(month) || !Number.isFinite(year)) return null;
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const seasonCode = month >= 7 ? year + 1 : year;
  const season = `${seasonCode - 1}/${String(seasonCode).slice(-2)}`;
  return { iso, seasonCode, season, month, day };
}

function detectFourHills(categoryCode: string, place: string, month: number, day: number): boolean {
  if (categoryCode !== "WC") return false;
  const isVenue = /oberstdorf|garmisch|innsbruck|bischofshofen/i.test(place);
  if (!isVenue) return false;
  return (month === 12 && day >= 26) || (month === 1 && day <= 8);
}

function detectSkiFlying(categoryCode: string, place: string, discipline: string): boolean {
  if (categoryCode === "SFWC") return true;
  if (/flying|skiflug/i.test(discipline)) return true;
  if (categoryCode === "WC" && /planica|vikersund|kulm|mitterndorf|tauplitz|harrachov/i.test(place)) {
    return true;
  }
  return false;
}

function extractProfileInfoValue(html: string, id: string): string | null {
  const re = new RegExp(
    `<li[^>]*id="${id}"[^>]*>[\\s\\S]*?<span[^>]*class="[^"]*profile-info__value[^"]*"[^>]*>([\\s\\S]*?)<\\/span>`,
    "i",
  );
  const m = html.match(re);
  if (!m) return null;
  const val = stripTags(m[1]).trim();
  return val || null;
}

/**
 * Parst die vollständige FIS-Athleten-Biografie & Karriere-Ergebnisseite
 * (`athlete-biography.html?sectorcode=JP&competitorid=<id>&type=result&limit=1000`).
 */
export function parseFisAthleteBiographyHtml(
  competitorId: string,
  html: string,
): AthleteCareerProfile {
  const h1Match = html.match(/<h1[^>]*class="[^"]*athlete-profile__name[^"]*"[^>]*>([\s\S]*?)<\/h1>/i);
  let name = `Athlet #${competitorId}`;
  if (h1Match) {
    // Button/Audio-Markup aus der H1 entfernen
    const cleanH1 = h1Match[1]
      .replace(/<button[\s\S]*?<\/button>/gi, " ")
      .replace(/<audio[\s\S]*?<\/audio>/gi, " ");
    const formatted = formatFisUpperSurname(cleanH1);
    if (formatted) name = formatted;
  }

  const clubMatch = html.match(/<div[^>]*class="[^"]*athlete-profile__team[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const club = clubMatch ? stripTags(clubMatch[1]).trim() || null : null;

  const nationBlockMatch = html.match(
    /<div[^>]*class="[^"]*athlete-profile__country[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i,
  );
  const nationScope = nationBlockMatch ? nationBlockMatch[1] : html.slice(0, 15000);
  const nationShortMatch = nationScope.match(
    /<span[^>]*class="[^"]*country__name-short[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
  );
  const nationFullMatch = nationScope.match(
    /<span[^>]*class="[^"]*country__name"[^>]*>([\s\S]*?)<\/span>/i,
  );
  const nation = nationShortMatch ? stripTags(nationShortMatch[1]).toUpperCase() : "";
  const countryName = nationFullMatch ? stripTags(nationFullMatch[1]).trim() || null : null;

  const fisCode = extractProfileInfoValue(html, "FIS Code");
  const birthdate = extractProfileInfoValue(html, "Birthdate");
  const ageStr = extractProfileInfoValue(html, "Age");
  const age = ageStr ? parseNumber(ageStr) : null;
  const status = extractProfileInfoValue(html, "Status");
  const skis = extractProfileInfoValue(html, "Skis");

  const resultsIdx = html.indexOf('id="results-body"');
  const resultsScope = resultsIdx >= 0 ? html.slice(resultsIdx) : html;
  const results: AthleteCareerResult[] = [];
  const seasonSet = new Set<string>();

  const rowRe =
    /<a[^>]*class="[^"]*table-row[^"]*"[^>]*href="([^"]*raceid=(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;

  for (const m of rowRe[Symbol.matchAll](resultsScope)) {
    const href = m[1];
    const raceId = m[2];
    const body = m[3];

    const dateMatch = body.match(
      /<div[^>]*class="[^"]*g-xs-4[^"]*justify-left[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    );
    const parsedDate = dateMatch ? parseFisDateToIsoAndSeason(stripTags(dateMatch[1])) : null;
    if (!parsedDate) continue;

    const placeMatch = body.match(
      /<div[^>]*class="[^"]*g-md\s+g-lg\s+justify-left\s+hidden-sm-down[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    );
    const place = placeMatch ? stripTags(placeMatch[1]).trim() : "";

    const ctryMatch = body.match(
      /<span[^>]*class="[^"]*country__name-short[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
    );
    const country = ctryMatch ? stripTags(ctryMatch[1]).toUpperCase() : "";

    const catCodeMatch = body.match(
      /<div[^>]*class="[^"]*hidden-sm-up[^"]*"[^>]*>([^<]{1,12})<\/div>/i,
    );
    const catNameMatch = body.match(
      /<div[^>]*class="[^"]*g-md-5\s+g-lg-5\s+justify-left\s+hidden-sm-down[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    );
    const discMatch = body.match(
      /<div[^>]*class="[^"]*g-md-3\s+g-lg-3\s+justify-left\s+hidden-sm-down[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    );
    const posMatch = body.match(
      /<div[^>]*class="[^"]*g-xs-24\s+g-sm\s+g-md\s+g-lg\s+justify-right[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    );

    const categoryCode = catCodeMatch ? stripTags(catCodeMatch[1]).toUpperCase() : "OTHER";
    const categoryName = catNameMatch ? stripTags(catNameMatch[1]).trim() : categoryCode;
    const discipline = discMatch ? stripTags(discMatch[1]).trim() : "Individual";
    const positionText = posMatch ? stripTags(posMatch[1]).trim() || "—" : "—";
    const posNum = /^\d+$/.test(positionText) ? Number(positionText) : null;

    seasonSet.add(parsedDate.season);
    results.push({
      raceId,
      date: parsedDate.iso,
      season: parsedDate.season,
      seasonCode: parsedDate.seasonCode,
      place,
      country,
      categoryCode,
      categoryName,
      discipline,
      position: posNum,
      positionText,
      isFourHills: detectFourHills(categoryCode, place, parsedDate.month, parsedDate.day),
      isSkiFlying: detectSkiFlying(categoryCode, place, discipline),
      isTeam: /team|mixed/i.test(discipline),
      isQualification: /qual/i.test(discipline),
      fisUrl: href.startsWith("http") ? href : `${FIS_WEB_BASE}${href}`,
    });
  }

  const seasons = [...seasonSet].sort((a, b) => b.localeCompare(a));

  return {
    competitorId,
    fisCode,
    name,
    nation,
    countryName,
    club,
    birthdate,
    age,
    status,
    skis,
    fisProfileUrl: `${FIS_WEB_BASE}/DB/general/athlete-biography.html?sectorcode=JP&competitorid=${competitorId}&type=result`,
    seasons,
    results,
    fetchedAt: new Date().toISOString(),
  };
}

const athleteMemCache = new Map<string, { data: AthleteCareerProfile; expiresAt: number }>();

export async function fetchFisAthleteCareer(
  competitorIdRaw: string,
  calendarStatusUrl?: string,
): Promise<AthleteCareerProfile> {
  const competitorId = competitorIdRaw.replace(/[^\d]/g, "");
  if (!competitorId) {
    throw new Error("Ungültige FIS Competitor-ID");
  }

  const now = Date.now();
  const mem = athleteMemCache.get(competitorId);
  if (mem && mem.expiresAt > now) return mem.data;

  const edgeKey = new Request(`https://cache.sports-live-hub.internal/fis-athlete/${competitorId}`);
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (cache) {
      const hit = await cache.match(edgeKey);
      if (hit) {
        const parsed = (await hit.json()) as AthleteCareerProfile;
        athleteMemCache.set(competitorId, { data: parsed, expiresAt: now + 1800_000 });
        return parsed;
      }
    }
  } catch {
    // Ignore edge cache errors in tests
  }

  // 1. Primärquelle: vorgecachte GitHub-Pages-JSON-Dateien + raw.githubusercontent.com Backup
  //    (20ms, kein FIS-WAF-Block auf Cloudflare-IPs, und cacheTtlByStatus verhindert 404-Caching!)
  const candidateJsonUrls: string[] = [];
  if (calendarStatusUrl) {
    const baseDir = calendarStatusUrl.replace(/\/[^/]*$/, "");
    candidateJsonUrls.push(`${baseDir}/athletes/${competitorId}.json`);
    const ghPagesMatch = baseDir.match(/^https:\/\/([^.]+)\.github\.io\/([^/]+)/i);
    if (ghPagesMatch) {
      candidateJsonUrls.push(
        `https://raw.githubusercontent.com/${ghPagesMatch[1]}/${ghPagesMatch[2]}/main/docs/athletes/${competitorId}.json`,
      );
    }
  }

  let cdnDebug = "";
  for (const jsonUrl of candidateJsonUrls) {
    try {
      const ghResp = await fetch(jsonUrl, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        cf: { cacheTtlByStatus: { "200-299": 900, "400-599": 0 } },
      } as RequestInit);
      if (ghResp.ok) {
        const ghProfile = (await ghResp.json()) as AthleteCareerProfile;
        if (ghProfile && Array.isArray(ghProfile.results)) {
          athleteMemCache.set(competitorId, { data: ghProfile, expiresAt: now + 1800_000 });
          try {
            const cache = (caches as unknown as { default?: Cache }).default;
            if (cache) {
              await cache.put(
                edgeKey,
                new Response(JSON.stringify(ghProfile), {
                  headers: {
                    "Content-Type": "application/json",
                    "Cache-Control": "public, max-age=1800",
                  },
                }),
              );
            }
          } catch {
            // Ignore
          }
          return ghProfile;
        }
      } else {
        cdnDebug += `[CDN ${ghResp.status}] `;
      }
    } catch {
      cdnDebug += "[CDN err] ";
    }
  }

  // 2. Fallback: Direktabruf von fis-ski.com (für Athleten außerhalb der aktuellen WC-Liste)
  const url = `${FIS_WEB_BASE}/DB/general/athlete-biography.html?sectorcode=JP&competitorid=${competitorId}&type=result&limit=1000`;
  const resp = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "en-US,en;q=0.9,de;q=0.8",
    },
  });
  if (!resp.ok) {
    throw new Error(`FIS Athleten-Profil nicht erreichbar (${cdnDebug}FIS HTTP ${resp.status})`);
  }
  const html = await resp.text();
  const profile = parseFisAthleteBiographyHtml(competitorId, html);

  athleteMemCache.set(competitorId, { data: profile, expiresAt: now + 1800_000 });
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (cache && profile.results.length > 0) {
      await cache.put(
        edgeKey,
        new Response(JSON.stringify(profile), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=1800",
          },
        }),
      );
    }
  } catch {
    // Ignore
  }

  return profile;
}

function roundStateLabel(code: string): string {
  const c = code.toLowerCase();
  if (c === "t") return "Training";
  if (c === "t1") return "Training 1";
  if (c === "t2") return "Training 2";
  if (c === "t3") return "Training 3";
  if (c === "t4") return "Training 4";
  if (c === "tr" || c === "p") return "Probedurchgang";
  if (c === "qu" || c === "q") return "Qualifikation";
  if (c === "r1") return "1. Durchgang";
  if (c === "r2" || c === "f") return "Finale (DG 2)";
  return code.toUpperCase();
}

export async function fetchSkiJumpingLive(
  codexRaw: string,
  requestedRound?: string | null,
): Promise<SkiJumpingLivePayload> {
  const codex = codexRaw.replace(/[^\d]/g, "").padStart(4, "0");
  const codexNumStr = String(Number(codex)); // Berkutschi nutzt Codex ohne führende Nullen (z.B. "321", "19")
  const basePath = `/jp-${codex}`;
  const cleanRound =
    requestedRound && /^[a-z0-9]{1,6}$/i.test(requestedRound) ? requestedRound.toLowerCase() : null;

  // Parallel FIS Live + Berkutschi Live JSON (+ optional gezielter Runden-Abruf) laden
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
    bkRoundResults,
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
    cleanRound
      ? fetchBerkutschiJson<Array<BerkutschiJumperResult | BerkutschiTeamRow>>(
          `/events/${codexNumStr}/results.json?round=${cleanRound}`,
        )
      : Promise.resolve(null),
  ]);

  const { version, isLiveActive: xmlLive } = parseLiveXmlVersion(
    liveXmlRes.text,
    liveXmlRes.lastModifiedMs,
  );
  const isTeamFis = /<ul[^>]*class="[^"]*\bteam\b[^"]*"/i.test(resultsHtml);
  let standings = parseResultsPdaHtml(resultsHtml);
  const startlistFis = parseStartlistPdaHtml(startlistHtml);
  let currentJumper = parseFollowPdaHtml(followHtml);

  const availableRounds: SkiJumpingRoundOption[] = (bkEvent?.data?.available_states ?? []).map(
    (code) => ({
      id: code.toLowerCase(),
      label: roundStateLabel(code),
    }),
  );

  // Wenn explizit eine Runde (z. B. Training, Probe, DG 1) gewählt wurde, diese aus Berkutschi laden!
  if (cleanRound && bkRoundResults && bkRoundResults.length > 0) {
    const parsedRound = buildRowsFromBerkutschi(bkRoundResults);
    if (parsedRound.length > 0) {
      standings = parsedRound;
    }
  } else if (isTeamFis || standings.length === 0) {
    const bkLiveRows = bkEvent?.data?.results ?? [];
    let mergedBkRows = [...bkLiveRows];
    const hasR1Fallback = Boolean(bkEvent?.data?.available_states?.includes("r1"));
    if (isTeamFis && hasR1Fallback && bkLiveRows.length < 8) {
      const r1Fetched = await fetchBerkutschiJson<Array<BerkutschiJumperResult | BerkutschiTeamRow>>(
        `/events/${codexNumStr}/results.json?round=r1`,
      );
      if (r1Fetched && r1Fetched.length > 0) {
        const seenNations = new Set(
          (bkLiveRows as BerkutschiTeamRow[]).map((t) => String(t.nation ?? "").toLowerCase()),
        );
        for (const t of r1Fetched as BerkutschiTeamRow[]) {
          const nat = String(t.nation ?? "").toLowerCase();
          if (!seenNations.has(nat)) {
            mergedBkRows.push(t);
          }
        }
      }
    }
    const parsedBk = buildRowsFromBerkutschi(mergedBkRows);
    if (parsedBk.length > 0) {
      standings = parsedBk;
    }
  } else if (bkEvent?.data?.results && bkEvent.data.results.length > 0) {
    // DSQ/DNS/NPS Status aus Berkutschi in FIS-Ergebnisse hineinmergen, falls FIS sie nicht zeigt
    const bkParsed = buildRowsFromBerkutschi(bkEvent.data.results);
    const seenBibs = new Set(standings.map((s) => s.bib));
    for (const row of bkParsed) {
      if (row.status && row.status !== "ok") {
        const existing = standings.find((s) => s.bib === row.bib);
        if (existing) {
          existing.status = row.status;
          existing.statusReason = existing.statusReason ?? row.statusReason;
        } else if (!seenBibs.has(row.bib)) {
          standings.push(row);
          seenBibs.add(row.bib);
        }
      }
    }
  }

  // Aktuellen Springer aus Berkutschi ergänzen/befüllen (inkl. Live-Ampel, 5 Richter-Noten, Wind, Gate, Speed, To-Beat!)
  const bkLight = parseBerkutschiLight(bkEvent?.data?.light);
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
    const bkJudges = extractJudgeScores(bkCur.judge, bkEvent?.data?.raceinfo?.judges);
    const bkJudgeTotal = parseNumber(bkCur.judgetotal?.points);

    if (currentJumper) {
      if (currentJumper.light === "idle" && bkLight) currentJumper.light = bkLight;
      if (currentJumper.windMs === null) currentJumper.windMs = bkWind;
      if (currentJumper.windComp === null) currentJumper.windComp = bkWindComp;
      if (currentJumper.speedKmh === null) currentJumper.speedKmh = bkSpeed;
      if (currentJumper.gate === null) currentJumper.gate = bkGate;
      if (currentJumper.toBeatMeters === null) currentJumper.toBeatMeters = bkToBeat;
      if (currentJumper.lastDistM === null) currentJumper.lastDistM = bkDist;
      if (bkJudges.length > 0) currentJumper.judgeScores = bkJudges;
      if (bkJudgeTotal !== null) currentJumper.judgeTotalPts = bkJudgeTotal;
    } else if (bkName) {
      const resolvedLight: StartLightStatus = bkLight ?? (xmlLive ? "yellow" : "idle");
      currentJumper = {
        bib: parseBibNumber(bkCur.bib),
        name: bkName,
        nation: String(bkCur.nat ?? "").toUpperCase(),
        light: resolvedLight,
        gate: bkGate,
        toBeatMeters: bkToBeat,
        windMs: bkWind,
        windComp: bkWindComp,
        speedKmh: bkSpeed,
        currentRank: parseNumber(bkCur.cumul?.rank),
        lastDistM: bkDist,
        judgeScores: bkJudges.length > 0 ? bkJudges : undefined,
        judgeTotalPts: bkJudgeTotal,
        statusText:
          resolvedLight === "green"
            ? "Startfreigabe – Springer geht vom Balken"
            : resolvedLight === "red"
              ? "Windpause – Start verzögert"
              : xmlLive
                ? "Live am Balken / letzter Sprung"
                : "Letzter gewerteter Sprung",
      };
    }
  }

  const isLiveActive =
    xmlLive ||
    Boolean(followHtml.trim()) ||
    Boolean(bkEvent?.data?.next?.lastname) ||
    Boolean(bkLight);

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
      toBeatMeters: null,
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

  const isRound2 = cleanRound
    ? cleanRound === "r2" || cleanRound === "f"
    : /2|final/i.test(roundHeader) || bkEvent?.data?.status === "r2";

  const jumpedBibs = new Set(
    standings
      .filter((s) => {
        if (s.status && s.status !== "ok") return false;
        if (isRound2) {
          return s.r2Dist !== null || (!isLiveActive && (s.rank !== null || s.totalPts !== null));
        }
        return s.r1Dist !== null || s.r2Dist !== null || s.rank !== null || s.totalPts !== null;
      })
      .map((s) => s.bib),
  );

  const combinedStartlist = bkStartJumpers.length > 0 ? bkStartJumpers : startlistFis;
  // Bei abgeschlossenen Bewerben oder historisch gewählten Runden keine veraltete "Als Nächstes"-Warteschlange anzeigen!
  const isViewingPastRound = Boolean(cleanRound && cleanRound !== bkEvent?.data?.status?.toLowerCase());
  let nextJumpers =
    isLiveActive && !isViewingPastRound
      ? combinedStartlist
          .filter((item) => !jumpedBibs.has(item.bib) && item.bib !== currentJumper?.bib)
          .slice(0, 60)
      : [];

  // Wenn Berkutschi explizit `data.next` liefert, diesen Springer ganz an Position 1 von `nextJumpers` setzen!
  const bkNext = bkEvent?.data?.next;
  if (isLiveActive && !isViewingPastRound && bkNext?.lastname) {
    const nextBib = parseBibNumber(bkNext.bib) ?? 0;
    const nextName = [bkNext.firstname, formatCommaName(String(bkNext.lastname))]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (nextName && nextBib !== currentJumper?.bib) {
      nextJumpers = [
        {
          bib: nextBib,
          name: nextName,
          nation: String(bkNext.nat ?? "").toUpperCase(),
          currentRank: null,
          r1Points: null,
        },
        ...nextJumpers.filter((x) => x.bib !== nextBib),
      ].slice(0, 60);
    }
  }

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
  const resolvedPlace = stripTags(eventPlace) || bkPlace || preset?.place || `FIS Event jp-${codex}`;

  // Lokales Schanzen-Wetter (Open-Meteo, 10 Min. Edge-Cache, mit exakten GPS-Koordinaten)
  const coords = resolveHillCoords(
    resolvedPlace,
    bkEvent?.event?.hill?.location?.lat,
    bkEvent?.event?.hill?.location?.lng,
  );
  const weather = coords ? await fetchHillWeather(coords.lat, coords.lng) : null;

  // Vollständige Startliste zusammenbauen (Gestartet, Am Balken, Ausstehend, DSQ, DNS, NPS)
  const standingByBib = new Map<number, SkiJumpingStandingRow>();
  for (const s of standings) {
    standingByBib.set(s.bib, s);
  }
  const fullStartMap = new Map<number, StartlistEntry>();
  for (const item of combinedStartlist) {
    const stRow = standingByBib.get(item.bib);
    let status: StartlistEntry["status"] = "upcoming";
    if (stRow?.status === "dsq") status = "dsq";
    else if (stRow?.status === "dns") status = "dns";
    else if (stRow?.status === "nps") status = "nps";
    else if (currentJumper?.bib === item.bib && isLiveActive) status = "current";
    else if (jumpedBibs.has(item.bib)) status = "jumped";
    fullStartMap.set(item.bib, {
      bib: item.bib,
      name: stRow?.name ?? item.name,
      nation: stRow?.nation || item.nation,
      status,
      statusReason: stRow?.statusReason ?? null,
      rank: stRow?.rank ?? null,
      distM: stRow ? stRow.r2Dist ?? stRow.r1Dist : null,
      totalPts: stRow?.totalPts ?? null,
    });
  }
  for (const s of standings) {
    if (!fullStartMap.has(s.bib)) {
      fullStartMap.set(s.bib, {
        bib: s.bib,
        name: s.name,
        nation: s.nation,
        status:
          s.status === "dsq"
            ? "dsq"
            : s.status === "dns"
              ? "dns"
              : s.status === "nps"
                ? "nps"
                : currentJumper?.bib === s.bib && isLiveActive
                  ? "current"
                  : "jumped",
        statusReason: s.statusReason ?? null,
        rank: s.rank,
        distM: s.r2Dist ?? s.r1Dist,
        totalPts: s.totalPts,
      });
    }
  }
  const startlist = [...fullStartMap.values()].sort((a, b) => a.bib - b.bib);

  return {
    codex,
    eventPlace: resolvedPlace,
    eventTitle: stripTags(eventTitle) || preset?.label || "FIS Ski Jumping",
    roundHeader: cleanRound
      ? roundStateLabel(cleanRound)
      : stripTags(roundHeader).replace(/^-\s*/, "") ||
        (bkEvent?.data?.status === "r2" ? "Final Round" : isLiveActive ? "Live" : "Ergebnis"),
    hillSize,
    kPoint,
    liveVersion: version,
    isLiveActive,
    availableRounds,
    selectedRound: cleanRound ?? bkEvent?.data?.status?.toLowerCase() ?? null,
    tickerMessages: [...tickerSet],
    currentJumper,
    nextJumpers,
    startlist,
    windAverageMs: latestWindMs,
    windCorridorMinMs: -1.5,
    windCorridorMaxMs: 2.0,
    windSensors: buildHillWindSensors(latestWindMs),
    windHistory,
    weather,
    standings,
    fetchedAt: new Date().toISOString(),
  };
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&#8211;/g, "–")
    .replace(/&#8212;/g, "—")
    .replace(/&#8220;|&#8221;|&#8222;/g, '"');
}

export function parseRssNewsXml(xml: string, source: string): SkiNewsItem[] {
  const items: SkiNewsItem[] = [];
  for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const block = m[1];
    const titleM = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkM = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const descM = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i);
    const dateM = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i);

    const title = titleM ? stripTags(decodeXmlEntities(titleM[1])).trim() : "";
    const link = linkM ? stripTags(decodeXmlEntities(linkM[1])).trim() : "";
    if (!title || !link) continue;

    const summaryRaw = descM ? stripTags(decodeXmlEntities(descM[1])).trim() : "";
    const summary = summaryRaw.length > 260 ? `${summaryRaw.slice(0, 257).trim()}…` : summaryRaw;
    let publishedAt: string | null = null;
    if (dateM) {
      const ts = Date.parse(stripTags(dateM[1]).trim());
      if (Number.isFinite(ts)) publishedAt = new Date(ts).toISOString();
    }

    items.push({
      id: `${source}:${link}`,
      title,
      summary,
      link,
      publishedAt,
      source,
    });
  }
  return items;
}

const newsMemCache = { data: [] as SkiNewsItem[], expiresAt: 0 };

export async function fetchSkiJumpingNews(): Promise<SkiNewsItem[]> {
  const now = Date.now();
  if (newsMemCache.expiresAt > now && newsMemCache.data.length > 0) {
    return newsMemCache.data;
  }

  const feeds: Array<{ url: string; source: string }> = [
    { url: "https://berkutschi.com/de/front/news.rss", source: "Berkutschi" },
    { url: "https://www.skispringen.com/feed/", source: "skispringen.com" },
  ];

  const fetched = await Promise.all(
    feeds.map(async (f) => {
      try {
        const resp = await fetch(f.url, {
          headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml, text/xml" },
        });
        if (!resp.ok) return [];
        const xml = await resp.text();
        return parseRssNewsXml(xml, f.source);
      } catch {
        return [];
      }
    }),
  );

  const merged = fetched.flat();
  const seen = new Set<string>();
  const unique = merged.filter((item) => {
    const key = item.title.toLowerCase().slice(0, 50);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  unique.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  const top = unique.slice(0, 28);
  if (top.length > 0) {
    newsMemCache.data = top;
    newsMemCache.expiresAt = now + 900_000;
  }
  return top;
}

const medalsMemCache: { data: ChampionshipMedalsPayload | null; expiresAt: number } = {
  data: null,
  expiresAt: 0,
};

export async function fetchChampionshipMedals(
  calendarStatusUrl: string,
): Promise<ChampionshipMedalsPayload> {
  const now = Date.now();
  if (medalsMemCache.data && medalsMemCache.expiresAt > now) {
    return medalsMemCache.data;
  }

  const baseDir = calendarStatusUrl.replace(/\/[^/]*$/, "");
  const ghPagesMatch = baseDir.match(/^https:\/\/([^.]+)\.github\.io\/([^/]+)/i);
  const urls = [`${baseDir}/medals.json`];
  if (ghPagesMatch) {
    urls.push(
      `https://raw.githubusercontent.com/${ghPagesMatch[1]}/${ghPagesMatch[2]}/main/docs/medals.json`,
    );
  }

  for (const u of urls) {
    try {
      const resp = await fetch(u, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        cf: { cacheTtlByStatus: { "200-299": 1800, "400-599": 0 } },
      } as RequestInit);
      if (resp.ok) {
        const payload = (await resp.json()) as ChampionshipMedalsPayload;
        if (payload && Array.isArray(payload.events)) {
          medalsMemCache.data = payload;
          medalsMemCache.expiresAt = now + 1800_000;
          return payload;
        }
      }
    } catch {
      // try next
    }
  }

  return { events: [], nationTable: [], generatedAt: new Date().toISOString() };
}
