export type StartLightStatus = "green" | "yellow" | "red" | "idle";

export interface WindSensorReading {
  id: number;
  label: string;
  /** Position entlang der Schanze (0 = Tisch, 1 = Auslauf) */
  positionPct: number;
  /** Positiv = Aufwind (gut), Negativ = Rückenwind (schwierig) */
  speedMs: number;
  direction: "headwind" | "tailwind" | "calm";
  /** True, wenn aus dem offiziellen FIS-Mittelwert abgeleitet (statt Einzelsensor) */
  isEstimated: boolean;
}

export interface WindHistoryPoint {
  bib: number;
  name: string;
  nation: string;
  windMs: number;
  windComp: number;
  distanceM: number | null;
}

export interface JudgeScoreItem {
  order: number;
  nation: string;
  score: number;
  discarded: boolean;
}

export interface HillWeatherSnapshot {
  temperatureC: number;
  humidityPct: number;
  windSpeedMs: number;
  windGustsMs: number;
  windDirectionDeg: number;
  precipitationMm: number;
  weatherCode: number;
  conditionLabel: string;
}

export interface CurrentJumperState {
  bib: number | null;
  name: string;
  nation: string;
  light: StartLightStatus;
  gate: number | null;
  toBeatMeters: number | null;
  windMs: number | null;
  windComp: number | null;
  speedKmh: number | null;
  currentRank: number | null;
  lastDistM: number | null;
  judgeScores?: JudgeScoreItem[];
  judgeTotalPts?: number | null;
  statusText: string;
}

export interface NextJumperItem {
  bib: number;
  name: string;
  nation: string;
  currentRank: number | null;
  r1Points: number | null;
}

export interface SkiJumpingStandingRow {
  rank: number | null;
  prevRank: number | null;
  bib: number;
  name: string;
  nation: string;
  r1Dist: number | null;
  r1Pts: number | null;
  r1Rank: number | null;
  r2Dist: number | null;
  r2Pts: number | null;
  speedKmh: number | null;
  windMs: number | null;
  windComp: number | null;
  gate: number | null;
  gateComp: number | null;
  judgePts: number | null;
  distPts: number | null;
  totalPts: number | null;
  diff: number | null;
  status?: "ok" | "dsq" | "dns" | "nps";
  statusReason?: string | null;
}

export interface StartlistEntry {
  bib: number;
  name: string;
  nation: string;
  status: "jumped" | "current" | "upcoming" | "dsq" | "dns" | "nps";
  statusReason?: string | null;
  rank: number | null;
  distM: number | null;
  totalPts: number | null;
}

export interface SkiJumpingRoundOption {
  id: string;
  label: string;
}

export interface SkiJumpingLivePayload {
  codex: string;
  eventPlace: string;
  eventTitle: string;
  roundHeader: string;
  hillSize: number;
  kPoint: number;
  liveVersion: number | null;
  isLiveActive: boolean;
  availableRounds?: SkiJumpingRoundOption[];
  selectedRound?: string | null;
  tickerMessages: string[];
  currentJumper: CurrentJumperState | null;
  nextJumpers: NextJumperItem[];
  startlist?: StartlistEntry[];
  windAverageMs: number | null;
  windCorridorMinMs: number;
  windCorridorMaxMs: number;
  windSensors: WindSensorReading[];
  windHistory: WindHistoryPoint[];
  weather?: HillWeatherSnapshot | null;
  standings: SkiJumpingStandingRow[];
  fetchedAt: string;
}

export interface SkiNewsItem {
  id: string;
  title: string;
  summary: string;
  link: string;
  publishedAt: string | null;
  source: string;
}

export interface ChampionshipMedalPodium {
  raceId: string;
  date: string;
  season: string;
  categoryCode: "WSC" | "SFWC" | "OWG";
  categoryLabel: string;
  place: string;
  country: string;
  discipline: string;
  fisUrl: string;
  gold: Array<{ name: string; nation: string; competitorId: string }>;
  silver: Array<{ name: string; nation: string; competitorId: string }>;
  bronze: Array<{ name: string; nation: string; competitorId: string }>;
}

export interface ChampionshipNationMedalRow {
  nation: string;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
}

export interface ChampionshipMedalsPayload {
  events: ChampionshipMedalPodium[];
  nationTable: ChampionshipNationMedalRow[];
  generatedAt: string;
}

export interface OverallWcEntry {
  rank: number;
  name: string;
  nation: string;
  points: number;
  competitorId?: string | null;
}

export type SkiCupCode = "WC" | "4H" | "SF" | "RAW" | "NC" | "GP" | "COC";

export interface SkiCupStandingsSeasonPayload {
  seasonCode: number;
  seasonLabel: string;
  availableSeasons: number[];
  cups: {
    m: Partial<Record<SkiCupCode, OverallWcEntry[]>>;
    l: Partial<Record<SkiCupCode, OverallWcEntry[]>>;
  };
  fetchedAt: string;
}

export type AthleteResultCategoryFilter =
  | "ALL"
  | "WC"
  | "4HT"
  | "WSC"
  | "OWG"
  | "SFWC"
  | "SF"
  | "GP"
  | "COC"
  | "OTHER";

export interface AthleteCareerResult {
  raceId: string;
  date: string;
  season: string;
  seasonCode: number;
  place: string;
  country: string;
  categoryCode: string;
  categoryName: string;
  discipline: string;
  position: number | null;
  positionText: string;
  isFourHills: boolean;
  isSkiFlying: boolean;
  isTeam: boolean;
  isQualification: boolean;
  fisUrl: string;
}

export interface AthleteCareerProfile {
  competitorId: string;
  fisCode: string | null;
  name: string;
  nation: string;
  countryName: string | null;
  club: string | null;
  birthdate: string | null;
  age: number | null;
  status: string | null;
  skis: string | null;
  fisProfileUrl: string;
  seasons: string[];
  results: AthleteCareerResult[];
  fetchedAt: string;
}

export interface SkiJumpingPresetEvent {
  codex: string;
  label: string;
  place: string;
  date: string;
  startUtc?: string | null;
  gender?: "m" | "l" | "a";
  category?: string;
  isQualification?: boolean;
  hillSize: number;
  kPoint: number;
  status: "live" | "upcoming" | "finished";
}

export interface SkiJumpingScheduleItem {
  raceId: string;
  codex: string | null;
  category: string;
  place: string;
  country: string;
  date: string;
  startUtc: string | null;
  gender: "m" | "l" | "a";
  discipline: string;
  isQualification: boolean;
  isTeam: boolean;
  hillInfo: string | null;
  hasResults: boolean;
}

export interface SkiJumpingEventsPayload {
  presets: SkiJumpingPresetEvent[];
  nextUpcoming: SkiJumpingScheduleItem | null;
  schedule: SkiJumpingScheduleItem[];
  overallWc: {
    men: OverallWcEntry[];
    women: OverallWcEntry[];
  };
  calendarGeneratedUtc: string | null;
}
