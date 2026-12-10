export type MiniSectorColor = "purple" | "green" | "yellow" | "pit" | "none";

export type TyreCompound =
  | "SOFT"
  | "MEDIUM"
  | "HARD"
  | "INTERMEDIATE"
  | "WET"
  | "UNKNOWN";

export interface F1SessionSummary {
  sessionKey: number;
  meetingKey: number;
  year: number;
  countryName: string;
  location: string;
  circuitShortName: string;
  sessionName: string;
  sessionType: string;
  dateStart: string;
  dateEnd: string;
}

export interface F1Driver {
  driverNumber: number;
  acronym: string;
  fullName: string;
  broadcastName: string;
  teamName: string;
  teamColour: string;
  countryCode: string;
  headshotUrl: string | null;
}

export interface F1LapSummary {
  driverNumber: number;
  lapNumber: number;
  dateStart: string | null;
  lapDuration: number | null;
  durationS1: number | null;
  durationS2: number | null;
  durationS3: number | null;
  i1Speed: number | null;
  i2Speed: number | null;
  stSpeed: number | null;
  isPitOutLap: boolean;
  segmentsS1: MiniSectorColor[];
  segmentsS2: MiniSectorColor[];
  segmentsS3: MiniSectorColor[];
}

export interface F1Stint {
  driverNumber: number;
  stintNumber: number;
  compound: TyreCompound;
  lapStart: number;
  lapEnd: number;
  tyreAgeAtStart: number;
}

export interface F1PitStop {
  driverNumber: number;
  lapNumber: number;
  pitDuration: number | null;
  stopDuration: number | null;
  laneDuration: number | null;
  date: string;
}

export interface F1WeatherPoint {
  date: string;
  airTemp: number;
  trackTemp: number;
  humidity: number;
  pressure: number;
  rainfall: number;
  windSpeed: number;
  windDirection: number;
}

export interface F1RaceControlMsg {
  date: string;
  lapNumber: number | null;
  category: string;
  flag: string | null;
  scope: string | null;
  sector: number | null;
  driverNumber: number | null;
  message: string;
}

export interface F1StrategyMetrics {
  currentCompound: TyreCompound;
  tyreAgeLaps: number;
  stintCount: number;
  degSecPerLap: number | null;
  /** Geschätzte Position nach sofortigem Boxenstopp (Normal) */
  predictedRejoinPosNormal: number | null;
  /** Geschätzte Position nach Boxenstopp unter VSC/SC */
  predictedRejoinPosVsc: number | null;
  rejoinGapAheadNormal: number | null;
  rejoinGapBehindNormal: number | null;
  cleanAirNormal: boolean;
  cleanAirVsc: boolean;
  undercutThreatFrom: string[];
  undercutTargetAhead: string | null;
}

export interface F1TimingRow {
  position: number;
  driver: F1Driver;
  lapNumber: number;
  gapToLeaderSec: number | null;
  gapToLeaderText: string;
  intervalSec: number | null;
  intervalText: string;
  lastLapDuration: number | null;
  bestLapDuration: number | null;
  s1: number | null;
  s2: number | null;
  s3: number | null;
  speedTrap: number | null;
  segmentsS1: MiniSectorColor[];
  segmentsS2: MiniSectorColor[];
  segmentsS3: MiniSectorColor[];
  inPit: boolean;
  stints: F1Stint[];
  pitCount: number;
  strategy: F1StrategyMetrics;
}

export interface F1SessionOverviewPayload {
  session: F1SessionSummary;
  totalLaps: number;
  selectedLap: number;
  pitLossNormalSec: number;
  pitLossVscSec: number;
  trackStatus: "GREEN" | "YELLOW" | "SC" | "VSC" | "RED";
  weatherLatest: F1WeatherPoint | null;
  weatherHistory: F1WeatherPoint[];
  raceControl: F1RaceControlMsg[];
  drivers: F1Driver[];
  timingRows: F1TimingRow[];
  stints: F1Stint[];
  pits: F1PitStop[];
  /** Bereinigte Rundenzeiten je Fahrer für den Reifenabbau-Vergleich */
  lapTimesByDriver: Record<
    number,
    Array<{ lap: number; time: number; compound: TyreCompound; isPit: boolean }>
  >;
  isLiveSession: boolean;
  liveAuthConfigured: boolean;
  fetchedAt: string;
}

export interface F1TelemetryPoint {
  distPct: number;
  distM: number;
  timeSec: number;
  speed: number;
  throttle: number;
  brake: number;
  gear: number;
  rpm: number;
  drs: number;
}

export interface F1DeltaPoint {
  distPct: number;
  distM: number;
  /** Positiv = Fahrer A ist schneller (Fahrer B liegt zurück) */
  deltaSec: number;
}

export interface F1TelemetryComparePayload {
  sessionKey: number;
  driverA: F1Driver;
  driverB: F1Driver;
  lapA: F1LapSummary;
  lapB: F1LapSummary;
  pointsA: F1TelemetryPoint[];
  pointsB: F1TelemetryPoint[];
  deltaSeries: F1DeltaPoint[];
  maxSpeedA: number;
  maxSpeedB: number;
  fetchedAt: string;
}

export interface F1TrackPoint {
  x: number;
  y: number;
}

export interface F1TrackCarPosition {
  driverNumber: number;
  acronym: string;
  teamColour: string;
  position: number | null;
  x: number;
  y: number;
}

export interface F1TrackMapPayload {
  sessionKey: number;
  lapNumber: number;
  circuitName: string;
  outline: F1TrackPoint[];
  startPoint: F1TrackPoint | null;
  cars: F1TrackCarPosition[];
  fetchedAt: string;
}

export interface F1TeamRadioItem {
  driverNumber: number;
  acronym: string;
  fullName: string;
  teamColour: string;
  date: string;
  recordingUrl: string;
  lapNumber: number | null;
}

export interface F1TeamRadioPayload {
  sessionKey: number;
  items: F1TeamRadioItem[];
  fetchedAt: string;
}
