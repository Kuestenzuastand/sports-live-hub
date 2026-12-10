import type {
  F1Driver,
  F1LapSummary,
  F1PitStop,
  F1RaceControlMsg,
  F1SessionOverviewPayload,
  F1SessionSummary,
  F1Stint,
  F1TeamRadioItem,
  F1TeamRadioPayload,
  F1TelemetryComparePayload,
  F1TrackCarPosition,
  F1TrackMapPayload,
  F1TrackPoint,
  F1WeatherPoint,
  TyreCompound,
} from "../../shared/formula1";
import {
  buildTimingAndStrategy,
  computeDeltaSeries,
  decodeMiniSectors,
  estimatePitLoss,
  normalizeCompound,
  normalizeTelemetryLap,
  type RawCarDataSample,
} from "./f1-strategy";

const OPENF1_BASE = "https://api.openf1.org/v1";
const USER_AGENT = "SportsLiveHub/1.1";

export interface OpenF1AuthConfig {
  username?: string;
  password?: string;
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

// In-Memory-Cache + In-Flight-Deduplizierung (funktioniert sowohl lokal in workerd als auch im Live-Worker)
const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const MAX_CACHE_ENTRIES = 120;

// Sanfter Rate-Limiter (max. ~2.2 Requests/Sekunde gegen OpenF1 Free Limit von 3 Req/s)
let nextAllowedRequestAt = 0;
async function waitForRateLimitSlot(minSpacingMs = 420): Promise<void> {
  const now = Date.now();
  const waitUntil = Math.max(now, nextAllowedRequestAt);
  nextAllowedRequestAt = waitUntil + minSpacingMs;
  const delay = waitUntil - now;
  if (delay > 0) {
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

function setCache(key: string, data: unknown, ttlSec: number): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    data,
    expiresAt: Date.now() + ttlSec * 1000,
  });
}

let cachedBearer: { token: string; expiresAt: number } | null = null;

async function getBearerToken(auth?: OpenF1AuthConfig): Promise<string | null> {
  if (!auth?.username || !auth?.password) return null;
  if (cachedBearer && Date.now() < cachedBearer.expiresAt - 60_000) {
    return cachedBearer.token;
  }
  try {
    const body = new URLSearchParams({
      username: auth.username,
      password: auth.password,
    });
    const resp = await fetch("https://api.openf1.org/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": USER_AGENT,
      },
      body,
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) return null;
    cachedBearer = {
      token: json.access_token,
      expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
    };
    return cachedBearer.token;
  } catch {
    return null;
  }
}

async function readEdgeCache<T>(cacheKeyUrl: string): Promise<T | null> {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return null;
    const hit = await cache.match(cacheKeyUrl);
    if (!hit) return null;
    return (await hit.json()) as T;
  } catch {
    return null;
  }
}

async function writeEdgeCache(cacheKeyUrl: string, data: unknown, ttlSec: number): Promise<void> {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return;
    const resp = new Response(JSON.stringify(data), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${ttlSec}`,
      },
    });
    await cache.put(cacheKeyUrl, resp);
  } catch {
    // Ignore edge cache errors in unit tests / local runtimes
  }
}

async function openF1Get<T>(
  pathWithQuery: string,
  auth?: OpenF1AuthConfig,
  cacheTtlSec = 3600,
): Promise<T> {
  const cached = responseCache.get(pathWithQuery);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data as T;
  }

  const edgeKey = `https://cache.sports-live-hub.internal/openf1${pathWithQuery}`;
  const edgeHit = await readEdgeCache<T>(edgeKey);
  if (edgeHit !== null) {
    setCache(pathWithQuery, edgeHit, cacheTtlSec);
    return edgeHit;
  }

  const pending = inFlightRequests.get(pathWithQuery);
  if (pending) {
    return (await pending) as T;
  }

  const exec = (async (): Promise<T> => {
    const url = `${OPENF1_BASE}${pathWithQuery}`;
    const token = await getBearerToken(auth);

    const headers: Record<string, string> = {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let lastStatus = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      await waitForRateLimitSlot(token ? 180 : 520);

      const resp = await fetch(url, { headers });
      lastStatus = resp.status;

      if (resp.status === 429 || resp.status >= 500) {
        const retryAfter = Number(resp.headers.get("Retry-After") ?? "0");
        const backoffMs = retryAfter > 0 ? retryAfter * 1000 : 1100 * Math.pow(1.65, attempt);
        await new Promise((r) => setTimeout(r, Math.min(6000, backoffMs)));
        continue;
      }
      if (!resp.ok) {
        throw new Error(`OpenF1 HTTP ${resp.status} für ${pathWithQuery}`);
      }
      const data = (await resp.json()) as T;
      setCache(pathWithQuery, data, cacheTtlSec);
      await writeEdgeCache(edgeKey, data, cacheTtlSec);
      return data;
    }

    throw new Error(`OpenF1 vorübergehend ausgelastet (HTTP ${lastStatus}) – bitte kurz erneut versuchen.`);
  })();

  inFlightRequests.set(pathWithQuery, exec);
  try {
    return await exec;
  } finally {
    inFlightRequests.delete(pathWithQuery);
  }
}

async function openF1GetOptional<T>(
  pathWithQuery: string,
  fallback: T,
  auth?: OpenF1AuthConfig,
  cacheTtlSec = 3600,
): Promise<T> {
  try {
    return await openF1Get<T>(pathWithQuery, auth, cacheTtlSec);
  } catch {
    return fallback;
  }
}

export async function fetchF1Sessions(
  year: number,
  auth?: OpenF1AuthConfig,
): Promise<F1SessionSummary[]> {
  const raw = await openF1Get<Array<Record<string, unknown>>>(
    `/sessions?year=${year}`,
    auth,
    1800,
  );
  // Fokus auf Rennen, Sprint & Qualifying (neueste zuerst)
  return raw
    .filter((s) => {
      const name = String(s.session_name ?? "").toLowerCase();
      return name.includes("race") || name.includes("sprint") || name.includes("qualifying");
    })
    .map((s) => ({
      sessionKey: Number(s.session_key),
      meetingKey: Number(s.meeting_key),
      year: Number(s.year),
      countryName: String(s.country_name ?? ""),
      location: String(s.location ?? ""),
      circuitShortName: String(s.circuit_short_name ?? ""),
      sessionName: String(s.session_name ?? ""),
      sessionType: String(s.session_type ?? ""),
      dateStart: String(s.date_start ?? ""),
      dateEnd: String(s.date_end ?? ""),
    }))
    .reverse();
}

function mapDriver(d: Record<string, unknown>): F1Driver {
  const hex = String(d.team_colour ?? "94a3b8").replace(/^#/, "");
  return {
    driverNumber: Number(d.driver_number),
    acronym: String(d.name_acronym ?? `#${d.driver_number}`),
    fullName: String(d.full_name ?? d.broadcast_name ?? `#${d.driver_number}`),
    broadcastName: String(d.broadcast_name ?? d.name_acronym ?? ""),
    teamName: String(d.team_name ?? "F1 Team"),
    teamColour: `#${hex || "94a3b8"}`,
    countryCode: String(d.country_code ?? ""),
    headshotUrl: d.headshot_url ? String(d.headshot_url) : null,
  };
}

function mapLap(l: Record<string, unknown>): F1LapSummary {
  const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    driverNumber: Number(l.driver_number),
    lapNumber: Number(l.lap_number),
    dateStart: l.date_start ? String(l.date_start) : null,
    lapDuration: numOrNull(l.lap_duration),
    durationS1: numOrNull(l.duration_sector_1),
    durationS2: numOrNull(l.duration_sector_2),
    durationS3: numOrNull(l.duration_sector_3),
    i1Speed: numOrNull(l.i1_speed),
    i2Speed: numOrNull(l.i2_speed),
    stSpeed: numOrNull(l.st_speed),
    isPitOutLap: Boolean(l.is_pit_out_lap),
    segmentsS1: decodeMiniSectors(l.segments_sector_1 as Array<number | null> | undefined),
    segmentsS2: decodeMiniSectors(l.segments_sector_2 as Array<number | null> | undefined),
    segmentsS3: decodeMiniSectors(l.segments_sector_3 as Array<number | null> | undefined),
  };
}

function deriveTrackStatus(messages: F1RaceControlMsg[]): F1SessionOverviewPayload["trackStatus"] {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    const txt = `${m.flag ?? ""} ${m.message}`.toUpperCase();
    if (txt.includes("RED FLAG")) return "RED";
    if (txt.includes("VIRTUAL SAFETY CAR DEPLOYED")) return "VSC";
    if (txt.includes("SAFETY CAR DEPLOYED")) return "SC";
    if (txt.includes("GREEN") || txt.includes("TRACK CLEAR") || txt.includes("ENDING")) return "GREEN";
    if (txt.includes("YELLOW")) return "YELLOW";
  }
  return "GREEN";
}

export async function fetchF1SessionOverview(
  sessionKey: number,
  requestedLap: number | null,
  auth?: OpenF1AuthConfig,
): Promise<F1SessionOverviewPayload> {
  // Sequentielle Kern-Abrufe + Edge-Cache verhindern 429-Bursts auf Cloudflare-IPs
  const sessionsRaw = await openF1Get<Array<Record<string, unknown>>>(`/sessions?session_key=${sessionKey}`, auth, 21600);
  const driversRaw = await openF1Get<Array<Record<string, unknown>>>(`/drivers?session_key=${sessionKey}`, auth, 21600);
  const lapsRaw = await openF1Get<Array<Record<string, unknown>>>(`/laps?session_key=${sessionKey}`, auth, 7200);

  // Sekundär-Daten mit Graceful Fallback, damit die Pit Wall auch bei OpenF1-Last nie komplett abbricht
  const stintsRaw = await openF1GetOptional<Array<Record<string, unknown>>>(`/stints?session_key=${sessionKey}`, [], auth, 7200);
  const pitsRaw = await openF1GetOptional<Array<Record<string, unknown>>>(`/pit?session_key=${sessionKey}`, [], auth, 7200);
  const weatherRaw = await openF1GetOptional<Array<Record<string, unknown>>>(`/weather?session_key=${sessionKey}`, [], auth, 7200);
  const rcRaw = await openF1GetOptional<Array<Record<string, unknown>>>(`/race_control?session_key=${sessionKey}`, [], auth, 3600);

  const s0 = sessionsRaw[0] ?? {};
  const session: F1SessionSummary = {
    sessionKey,
    meetingKey: Number(s0.meeting_key ?? 0),
    year: Number(s0.year ?? 2026),
    countryName: String(s0.country_name ?? ""),
    location: String(s0.location ?? ""),
    circuitShortName: String(s0.circuit_short_name ?? "F1"),
    sessionName: String(s0.session_name ?? "Session"),
    sessionType: String(s0.session_type ?? ""),
    dateStart: String(s0.date_start ?? ""),
    dateEnd: String(s0.date_end ?? ""),
  };

  // Fahrer deduplizieren
  const driverMap = new Map<number, F1Driver>();
  for (const d of driversRaw) {
    const mapped = mapDriver(d);
    if (!driverMap.has(mapped.driverNumber)) {
      driverMap.set(mapped.driverNumber, mapped);
    }
  }
  const drivers = [...driverMap.values()];

  const laps = lapsRaw.map(mapLap);
  const totalLaps = laps.reduce((max, l) => Math.max(max, l.lapNumber), 1);
  const selectedLap = requestedLap
    ? Math.max(1, Math.min(totalLaps, requestedLap))
    : totalLaps;

  const stints: F1Stint[] = stintsRaw.map((st) => ({
    driverNumber: Number(st.driver_number),
    stintNumber: Number(st.stint_number ?? 1),
    compound: normalizeCompound(st.compound as string | undefined),
    lapStart: Number(st.lap_start ?? 1),
    lapEnd: Number(st.lap_end ?? totalLaps),
    tyreAgeAtStart: Number(st.tyre_age_at_start ?? 0),
  }));

  const pits: F1PitStop[] = pitsRaw.map((p) => ({
    driverNumber: Number(p.driver_number),
    lapNumber: Number(p.lap_number ?? 0),
    pitDuration: typeof p.pit_duration === "number" ? p.pit_duration : null,
    stopDuration: typeof p.stop_duration === "number" ? p.stop_duration : null,
    laneDuration: typeof p.lane_duration === "number" ? p.lane_duration : null,
    date: String(p.date ?? ""),
  }));

  const weatherHistory: F1WeatherPoint[] = weatherRaw
    .filter((_, i) => i % Math.max(1, Math.floor(weatherRaw.length / 40)) === 0 || i === weatherRaw.length - 1)
    .map((w) => ({
      date: String(w.date ?? ""),
      airTemp: Number(w.air_temperature ?? 0),
      trackTemp: Number(w.track_temperature ?? 0),
      humidity: Number(w.humidity ?? 0),
      pressure: Number(w.pressure ?? 0),
      rainfall: Number(w.rainfall ?? 0),
      windSpeed: Number(w.wind_speed ?? 0),
      windDirection: Number(w.wind_direction ?? 0),
    }));

  const raceControlAll: F1RaceControlMsg[] = rcRaw.map((rc) => ({
    date: String(rc.date ?? ""),
    lapNumber: typeof rc.lap_number === "number" ? rc.lap_number : null,
    category: String(rc.category ?? ""),
    flag: rc.flag ? String(rc.flag) : null,
    scope: rc.scope ? String(rc.scope) : null,
    sector: typeof rc.sector === "number" ? rc.sector : null,
    driverNumber: typeof rc.driver_number === "number" ? rc.driver_number : null,
    message: String(rc.message ?? ""),
  }));

  const raceControlUpToLap = raceControlAll.filter(
    (m) => m.lapNumber === null || m.lapNumber <= selectedLap,
  );

  const { normalSec: pitLossNormalSec, vscSec: pitLossVscSec } = estimatePitLoss(pits);
  const timingRows = buildTimingAndStrategy({
    drivers,
    laps,
    stints,
    pits,
    selectedLap,
    pitLossNormalSec,
    pitLossVscSec,
  });

  // Kompakte Rundenzeiten-Historie je Fahrer (für Reifenabbau-Diagramm)
  const lapTimesByDriver: F1SessionOverviewPayload["lapTimesByDriver"] = {};
  for (const d of drivers) {
    const dStints = stints.filter((s) => s.driverNumber === d.driverNumber);
    const dLaps = laps
      .filter((l) => l.driverNumber === d.driverNumber && l.lapNumber <= selectedLap && l.lapDuration !== null)
      .sort((a, b) => a.lapNumber - b.lapNumber);
    lapTimesByDriver[d.driverNumber] = dLaps.map((l) => {
      const st = dStints.find((s) => l.lapNumber >= s.lapStart && l.lapNumber <= s.lapEnd);
      const compound: TyreCompound = st?.compound ?? "UNKNOWN";
      return {
        lap: l.lapNumber,
        time: l.lapDuration as number,
        compound,
        isPit: l.isPitOutLap,
      };
    });
  }

  const nowMs = Date.now();
  const startMs = session.dateStart ? Date.parse(session.dateStart) : NaN;
  const endMs = session.dateEnd ? Date.parse(session.dateEnd) : NaN;
  const isLiveSession =
    Number.isFinite(startMs) &&
    Number.isFinite(endMs) &&
    nowMs >= startMs - 15 * 60_000 &&
    nowMs <= endMs + 30 * 60_000;

  return {
    session,
    totalLaps,
    selectedLap,
    pitLossNormalSec,
    pitLossVscSec,
    trackStatus: deriveTrackStatus(raceControlUpToLap),
    weatherLatest: weatherHistory[weatherHistory.length - 1] ?? null,
    weatherHistory,
    raceControl: raceControlUpToLap.slice(-30).reverse(),
    drivers,
    timingRows,
    stints: stints.filter((s) => s.lapStart <= selectedLap),
    pits: pits.filter((p) => p.lapNumber <= selectedLap),
    lapTimesByDriver,
    isLiveSession,
    liveAuthConfigured: Boolean(auth?.username && auth?.password),
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchDriverLapCarData(
  sessionKey: number,
  driverNumber: number,
  lap: F1LapSummary,
  auth?: OpenF1AuthConfig,
): Promise<RawCarDataSample[]> {
  if (!lap.dateStart) return [];
  const startMs = Date.parse(lap.dateStart);
  const durSec = lap.lapDuration ?? 105;
  const endIso = new Date(startMs + (durSec + 1.5) * 1000).toISOString();
  const startIso = new Date(startMs).toISOString();

  const q = `/car_data?session_key=${sessionKey}&driver_number=${driverNumber}&date>=${encodeURIComponent(startIso)}&date<=${encodeURIComponent(endIso)}`;
  return await openF1Get<RawCarDataSample[]>(q, auth, 3600);
}

export async function fetchF1TelemetryCompare(params: {
  sessionKey: number;
  driverANum: number;
  driverBNum: number;
  lapANum: number;
  lapBNum: number;
  auth?: OpenF1AuthConfig;
}): Promise<F1TelemetryComparePayload> {
  const { sessionKey, driverANum, driverBNum, lapANum, lapBNum, auth } = params;

  // Nutze bereits gecachte Gesamt-Rundenliste statt 2 extra /laps-Anfragen!
  const [driversRaw, allLapsRaw] = await Promise.all([
    openF1Get<Array<Record<string, unknown>>>(`/drivers?session_key=${sessionKey}`, auth, 3600),
    openF1Get<Array<Record<string, unknown>>>(`/laps?session_key=${sessionKey}`, auth, 1800),
  ]);

  const drivers = driversRaw.map(mapDriver);
  const allLaps = allLapsRaw.map(mapLap);
  const driverA =
    drivers.find((d) => d.driverNumber === driverANum) ??
    ({
      driverNumber: driverANum,
      acronym: `#${driverANum}`,
      fullName: `Driver #${driverANum}`,
      broadcastName: `#${driverANum}`,
      teamName: "",
      teamColour: "#38bdf8",
      countryCode: "",
      headshotUrl: null,
    } satisfies F1Driver);
  const driverB =
    drivers.find((d) => d.driverNumber === driverBNum) ??
    ({
      driverNumber: driverBNum,
      acronym: `#${driverBNum}`,
      fullName: `Driver #${driverBNum}`,
      broadcastName: `#${driverBNum}`,
      teamName: "",
      teamColour: "#f97316",
      countryCode: "",
      headshotUrl: null,
    } satisfies F1Driver);

  const lapA = allLaps.find((l) => l.driverNumber === driverANum && l.lapNumber === lapANum) ?? null;
  const lapB = allLaps.find((l) => l.driverNumber === driverBNum && l.lapNumber === lapBNum) ?? null;
  if (!lapA || !lapB) {
    throw new Error("Ausgewählte Runde für einen der Fahrer nicht gefunden.");
  }

  const rawA = await fetchDriverLapCarData(sessionKey, driverANum, lapA, auth);
  const rawB = await fetchDriverLapCarData(sessionKey, driverBNum, lapB, auth);

  const pointsA = normalizeTelemetryLap(rawA, 220);
  const pointsB = normalizeTelemetryLap(rawB, 220);
  const deltaSeries = computeDeltaSeries(pointsA, pointsB, 100);

  return {
    sessionKey,
    driverA,
    driverB,
    lapA,
    lapB,
    pointsA,
    pointsB,
    deltaSeries,
    maxSpeedA: pointsA.reduce((m, p) => Math.max(m, p.speed), 0),
    maxSpeedB: pointsB.reduce((m, p) => Math.max(m, p.speed), 0),
    fetchedAt: new Date().toISOString(),
  };
}

interface RawLocationSample {
  driver_number: number;
  date: string;
  x: number;
  y: number;
  z?: number;
}

export async function fetchF1TrackMap(params: {
  sessionKey: number;
  lapNumber: number;
  auth?: OpenF1AuthConfig;
}): Promise<F1TrackMapPayload> {
  const { sessionKey, lapNumber, auth } = params;

  const [sessionsRaw, driversRaw] = await Promise.all([
    openF1Get<Array<Record<string, unknown>>>(`/sessions?session_key=${sessionKey}`, auth, 3600),
    openF1Get<Array<Record<string, unknown>>>(`/drivers?session_key=${sessionKey}`, auth, 3600),
  ]);

  const s0 = sessionsRaw[0] ?? {};
  const circuitName = String(s0.circuit_short_name ?? s0.location ?? "Circuit");
  const driverMap = new Map<number, F1Driver>();
  for (const d of driversRaw) {
    const mapped = mapDriver(d);
    if (!driverMap.has(mapped.driverNumber)) driverMap.set(mapped.driverNumber, mapped);
  }

  // Streckenkontur immer über eine feste saubere Referenzrunde (z.B. Runde 5) laden & 24h cachen,
  // damit beim Rundenwechsel NUR noch der 2.5s-Auto-Snapshot abgefragt werden muss!
  const allSessionLapsRaw = await openF1Get<Array<Record<string, unknown>>>(
    `/laps?session_key=${sessionKey}`,
    auth,
    1800,
  );
  const allLaps = allSessionLapsRaw.map(mapLap);
  const lapsAtSelected = allLaps.filter((l) => l.lapNumber === Math.max(1, lapNumber));

  const pickCleanLap = (list: F1LapSummary[]) =>
    list
      .filter((l) => l.dateStart && l.lapDuration && l.lapDuration > 45 && !l.isPitOutLap)
      .sort((a, b) => (a.lapDuration ?? 999) - (b.lapDuration ?? 999))[0] ??
    list.find((l) => l.dateStart);

  const refLap = pickCleanLap(lapsAtSelected) ?? pickCleanLap(allLaps);
  const outlineLap =
    pickCleanLap(allLaps.filter((l) => l.lapNumber === 5)) ??
    pickCleanLap(allLaps.filter((l) => l.lapNumber >= 3)) ??
    refLap;

  if (!outlineLap?.dateStart || !refLap?.dateStart) {
    return {
      sessionKey,
      lapNumber,
      circuitName,
      outline: [],
      startPoint: null,
      cars: [],
      fetchedAt: new Date().toISOString(),
    };
  }

  const outlineStartMs = Date.parse(outlineLap.dateStart);
  const outlineDur = outlineLap.lapDuration ?? 95;
  const outlineEndIso = new Date(outlineStartMs + (outlineDur + 1) * 1000).toISOString();

  // Snapshot-Zeitpunkt: ~35% in die gewählte Runde hinein, damit alle Autos sauber auf der Strecke verteilt sind
  const snapOffsetSec = Math.min(32, Math.max(8, (refLap.lapDuration ?? 90) * 0.35));
  const snapStartMs = Date.parse(refLap.dateStart) + snapOffsetSec * 1000;
  const snapStartIso = new Date(snapStartMs).toISOString();
  const snapEndIso = new Date(snapStartMs + 2800).toISOString();

  const outlineRaw = await openF1Get<RawLocationSample[]>(
    `/location?session_key=${sessionKey}&driver_number=${outlineLap.driverNumber}&date>=${encodeURIComponent(new Date(outlineStartMs).toISOString())}&date<=${encodeURIComponent(outlineEndIso)}`,
    auth,
    86400,
  );
  const snapRaw = await openF1Get<RawLocationSample[]>(
    `/location?session_key=${sessionKey}&date>=${encodeURIComponent(snapStartIso)}&date<=${encodeURIComponent(snapEndIso)}`,
    auth,
    1800,
  );

  // Ungültige (0,0) Punkte filtern
  const cleanOutline = outlineRaw.filter((p) => p.x !== 0 || p.y !== 0);
  if (cleanOutline.length < 10) {
    return {
      sessionKey,
      lapNumber,
      circuitName,
      outline: [],
      startPoint: null,
      cars: [],
      fetchedAt: new Date().toISOString(),
    };
  }

  // Normierung in ViewBox 520 x 360 (mit Padding 34px, Seitenverhältnis erhalten, Y-Achse invertiert für Kartenansicht)
  const W = 520;
  const H = 360;
  const PAD = 34;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of cleanOutline) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
  const offX = (W - spanX * scale) / 2;
  const offY = (H - spanY * scale) / 2;

  const project = (x: number, y: number): F1TrackPoint => ({
    x: Number((offX + (x - minX) * scale).toFixed(1)),
    y: Number((H - (offY + (y - minY) * scale)).toFixed(1)),
  });

  // Kontur auf max. ~170 Punkte reduzieren für flüssiges SVG
  const step = Math.max(1, Math.floor(cleanOutline.length / 170));
  const outline: F1TrackPoint[] = [];
  for (let i = 0; i < cleanOutline.length; i += step) {
    outline.push(project(cleanOutline[i].x, cleanOutline[i].y));
  }
  const startPoint = outline[0] ?? null;

  // Neueste Position je Fahrer aus dem Snapshot
  const latestByDriver = new Map<number, RawLocationSample>();
  for (const s of snapRaw) {
    if (s.x === 0 && s.y === 0) continue;
    const prev = latestByDriver.get(s.driver_number);
    if (!prev || s.date > prev.date) {
      latestByDriver.set(s.driver_number, s);
    }
  }

  const cars: F1TrackCarPosition[] = [];
  for (const [dNum, sample] of latestByDriver.entries()) {
    const drv = driverMap.get(dNum);
    const pt = project(sample.x, sample.y);
    cars.push({
      driverNumber: dNum,
      acronym: drv?.acronym ?? `#${dNum}`,
      teamColour: drv?.teamColour ?? "#94a3b8",
      position: null,
      x: pt.x,
      y: pt.y,
    });
  }

  return {
    sessionKey,
    lapNumber,
    circuitName,
    outline,
    startPoint,
    cars,
    fetchedAt: new Date().toISOString(),
  };
}

export async function fetchF1TeamRadio(
  sessionKey: number,
  auth?: OpenF1AuthConfig,
): Promise<F1TeamRadioPayload> {
  const driversRaw = await openF1GetOptional<Array<Record<string, unknown>>>(
    `/drivers?session_key=${sessionKey}`,
    [],
    auth,
    21600,
  );
  const lapsRaw = await openF1GetOptional<Array<Record<string, unknown>>>(
    `/laps?session_key=${sessionKey}`,
    [],
    auth,
    7200,
  );
  const radioRaw = await openF1GetOptional<Array<Record<string, unknown>>>(
    `/team_radio?session_key=${sessionKey}`,
    [],
    auth,
    3600,
  );

  const driverMap = new Map<number, F1Driver>();
  for (const d of driversRaw) {
    const mapped = mapDriver(d);
    if (!driverMap.has(mapped.driverNumber)) {
      driverMap.set(mapped.driverNumber, mapped);
    }
  }

  // Runden-Startzeiten je Fahrer für grobe Runden-Zuordnung der Funk-Clips
  const lapsByDriver = new Map<number, Array<{ lap: number; startMs: number }>>();
  for (const l of lapsRaw) {
    const dNum = Number(l.driver_number);
    const lap = Number(l.lap_number);
    const startMs = l.date_start ? Date.parse(String(l.date_start)) : NaN;
    if (!Number.isFinite(dNum) || !Number.isFinite(lap) || !Number.isFinite(startMs)) continue;
    const list = lapsByDriver.get(dNum) ?? [];
    list.push({ lap, startMs });
    lapsByDriver.set(dNum, list);
  }
  for (const list of lapsByDriver.values()) {
    list.sort((a, b) => a.startMs - b.startMs);
  }

  const items: F1TeamRadioItem[] = radioRaw
    .filter((r) => Boolean(r.recording_url))
    .map((r) => {
      const dNum = Number(r.driver_number);
      const drv = driverMap.get(dNum);
      const dateStr = String(r.date ?? "");
      const radioMs = dateStr ? Date.parse(dateStr) : NaN;
      let lapNumber: number | null = null;
      if (Number.isFinite(radioMs)) {
        const dLaps = lapsByDriver.get(dNum);
        if (dLaps && dLaps.length > 0) {
          for (let i = dLaps.length - 1; i >= 0; i--) {
            if (dLaps[i].startMs <= radioMs) {
              lapNumber = dLaps[i].lap;
              break;
            }
          }
        }
      }
      return {
        driverNumber: dNum,
        acronym: drv?.acronym ?? `#${dNum}`,
        fullName: drv?.fullName ?? `Fahrer #${dNum}`,
        teamColour: drv?.teamColour ?? "#94a3b8",
        date: dateStr,
        recordingUrl: String(r.recording_url),
        lapNumber,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  return {
    sessionKey,
    items,
    fetchedAt: new Date().toISOString(),
  };
}
