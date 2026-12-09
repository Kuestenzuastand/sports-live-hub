import type {
  F1Driver,
  F1LapSummary,
  F1PitStop,
  F1RaceControlMsg,
  F1SessionOverviewPayload,
  F1SessionSummary,
  F1Stint,
  F1TelemetryComparePayload,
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
const USER_AGENT = "SportsLiveHub/1.0";

export interface OpenF1AuthConfig {
  username?: string;
  password?: string;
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

async function openF1Get<T>(
  pathWithQuery: string,
  auth?: OpenF1AuthConfig,
  cacheTtlSec = 300,
): Promise<T> {
  const url = `${OPENF1_BASE}${pathWithQuery}`;
  const token = await getBearerToken(auth);

  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "application/json",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  // Bei 429 Too Many Requests kurz warten & einmal wiederholen
  for (let attempt = 0; attempt < 3; attempt++) {
    const resp = await fetch(url, {
      headers,
      cf: {
        cacheEverything: true,
        cacheTtl: cacheTtlSec,
      },
    } as RequestInit);

    if (resp.status === 429 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 650 * (attempt + 1)));
      continue;
    }
    if (!resp.ok) {
      throw new Error(`OpenF1 HTTP ${resp.status} für ${pathWithQuery}`);
    }
    return (await resp.json()) as T;
  }

  throw new Error(`OpenF1 Rate-Limit überschritten für ${pathWithQuery}`);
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
  // Gestaffelte Abrufe (je 2-3 parallel), um OpenF1 Free Rate-Limit (3 Req/s) sauber einzuhalten
  const [sessionsRaw, driversRaw, lapsRaw] = await Promise.all([
    openF1Get<Array<Record<string, unknown>>>(`/sessions?session_key=${sessionKey}`, auth, 3600),
    openF1Get<Array<Record<string, unknown>>>(`/drivers?session_key=${sessionKey}`, auth, 3600),
    openF1Get<Array<Record<string, unknown>>>(`/laps?session_key=${sessionKey}`, auth, 300),
  ]);

  const [stintsRaw, pitsRaw, weatherRaw, rcRaw] = await Promise.all([
    openF1Get<Array<Record<string, unknown>>>(`/stints?session_key=${sessionKey}`, auth, 300),
    openF1Get<Array<Record<string, unknown>>>(`/pit?session_key=${sessionKey}`, auth, 300),
    openF1Get<Array<Record<string, unknown>>>(`/weather?session_key=${sessionKey}`, auth, 300),
    openF1Get<Array<Record<string, unknown>>>(`/race_control?session_key=${sessionKey}`, auth, 120),
  ]);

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

  const [driversRaw, lapARaw, lapBRaw] = await Promise.all([
    openF1Get<Array<Record<string, unknown>>>(`/drivers?session_key=${sessionKey}`, auth, 3600),
    openF1Get<Array<Record<string, unknown>>>(
      `/laps?session_key=${sessionKey}&driver_number=${driverANum}&lap_number=${lapANum}`,
      auth,
      1800,
    ),
    openF1Get<Array<Record<string, unknown>>>(
      `/laps?session_key=${sessionKey}&driver_number=${driverBNum}&lap_number=${lapBNum}`,
      auth,
      1800,
    ),
  ]);

  const drivers = driversRaw.map(mapDriver);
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

  const lapA = lapARaw[0] ? mapLap(lapARaw[0]) : null;
  const lapB = lapBRaw[0] ? mapLap(lapBRaw[0]) : null;
  if (!lapA || !lapB) {
    throw new Error("Ausgewählte Runde für einen der Fahrer nicht gefunden.");
  }

  const [rawA, rawB] = await Promise.all([
    fetchDriverLapCarData(sessionKey, driverANum, lapA, auth),
    fetchDriverLapCarData(sessionKey, driverBNum, lapB, auth),
  ]);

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
