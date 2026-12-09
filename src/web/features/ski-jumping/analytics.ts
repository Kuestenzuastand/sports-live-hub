import type {
  OverallWcEntry,
  SkiJumpingStandingRow,
} from "../../../shared/ski-jumping";

export const WC_POINTS_TABLE = [
  100, 80, 60, 50, 45, 40, 36, 32, 29, 26,
  24, 22, 20, 18, 16, 15, 14, 13, 12, 11,
  10, 9, 8, 7, 6, 5, 4, 3, 2, 1,
];

export function wcPointsForRank(rank: number | null): number {
  if (!rank || rank < 1 || rank > WC_POINTS_TABLE.length) return 0;
  return WC_POINTS_TABLE[rank - 1];
}

export function normalizeAthleteKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function hillMeterValue(hillSize: number): number {
  if (hillSize >= 200) return 1.2; // Skifliegen
  if (hillSize <= 105) return 2.0; // Normalschanze
  return 1.8; // Großschanze
}

export interface LiveWcProjectionRow {
  projectedRank: number;
  baseRank: number | null;
  rankDelta: number | null; // Positiv = Plätze gewonnen
  name: string;
  nation: string;
  basePoints: number;
  liveRaceRank: number | null;
  liveRacePoints: number;
  projectedPoints: number;
  gapToYellow: number;
}

/**
 * Berechnet die Live-Hochrechnung für das Virtuelle Gelbe Trikot.
 * Wenn `addLivePoints` false ist (beendetes Archiv-Event bereits in FIS-Standings enthalten),
 * wird der offizielle Stand inkl. Event-Punkte-Anteil angezeigt.
 */
export function computeLiveWcProjection(
  officialStandings: OverallWcEntry[],
  raceRows: SkiJumpingStandingRow[],
  addLivePoints: boolean,
): LiveWcProjectionRow[] {
  const byKey = new Map<
    string,
    {
      name: string;
      nation: string;
      baseRank: number | null;
      basePoints: number;
      liveRaceRank: number | null;
      liveRacePoints: number;
    }
  >();

  for (const s of officialStandings) {
    const key = normalizeAthleteKey(s.name);
    byKey.set(key, {
      name: s.name,
      nation: s.nation,
      baseRank: s.rank,
      basePoints: s.points,
      liveRaceRank: null,
      liveRacePoints: 0,
    });
  }

  for (const r of raceRows) {
    const pts = wcPointsForRank(r.rank);
    if (pts === 0) continue;
    const key = normalizeAthleteKey(r.name);
    const existing = byKey.get(key);
    if (existing) {
      existing.liveRaceRank = r.rank;
      existing.liveRacePoints = pts;
    } else if (addLivePoints) {
      byKey.set(key, {
        name: r.name,
        nation: r.nation,
        baseRank: null,
        basePoints: 0,
        liveRaceRank: r.rank,
        liveRacePoints: pts,
      });
    }
  }

  const list = [...byKey.values()].map((item) => ({
    ...item,
    projectedPoints: addLivePoints ? item.basePoints + item.liveRacePoints : item.basePoints,
  }));

  list.sort((a, b) => b.projectedPoints - a.projectedPoints || (a.baseRank ?? 99) - (b.baseRank ?? 99));

  const leaderPts = list[0]?.projectedPoints ?? 0;

  return list.slice(0, 15).map((item, idx) => {
    const projectedRank = idx + 1;
    const rankDelta = item.baseRank !== null ? item.baseRank - projectedRank : null;
    return {
      projectedRank,
      baseRank: item.baseRank,
      rankDelta,
      name: item.name,
      nation: item.nation,
      basePoints: item.basePoints,
      liveRaceRank: item.liveRaceRank,
      liveRacePoints: item.liveRacePoints,
      projectedPoints: item.projectedPoints,
      gapToYellow: leaderPts - item.projectedPoints,
    };
  });
}

export interface CoachRequestResult {
  meterValue: number;
  min95DistanceM: number;
  gateBonusPts: number;
  windDeltaPts: number;
  adjustedToBeatM: number;
  toBeatWithoutGateBonusM: number;
  bonusValidAtToBeat: boolean;
}

/**
 * Offizieller FIS Coach-Request- & Wind-Rechner inklusive der 95%-HS-Regel:
 * Bei freiwilliger Gate-Verkürzung durch den Trainer gibt es die Gate-Bonuspunkte NUR,
 * wenn der Springer mindestens 95 % der Hillsize (auf halbe Meter aufgerundet) springt!
 */
export function computeCoachRequest(params: {
  hillSize: number;
  baseToBeatM: number;
  gateDelta: number; // Negativ = Luke verkürzen (z.B. -1, -2)
  windDeltaMs: number; // Positiv = mehr Aufwind, Negativ = mehr Rückenwind
}): CoachRequestResult {
  const { hillSize, baseToBeatM, gateDelta, windDeltaMs } = params;
  const meterValue = hillMeterValue(hillSize);
  const min95DistanceM = Math.ceil(hillSize * 0.95 * 2) / 2;

  const ptsPerGate = hillSize >= 200 ? 7.5 : hillSize <= 105 ? 3.5 : 4.5;
  const ptsPerWindMs = hillSize >= 200 ? 14.4 : hillSize <= 105 ? 8.0 : 10.8;

  // Negatives gateDelta (Luke runter) -> positiver Punktebonus -> weniger Meter nötig
  const gateBonusPts = Number((-gateDelta * ptsPerGate).toFixed(1));
  // Positives windDeltaMs (mehr Aufwind) -> mehr Abzug (negative Kompensation) -> mehr Meter nötig
  const windDeltaPts = Number((-windDeltaMs * ptsPerWindMs).toFixed(1));

  const toBeatWithoutGateBonusM = Number(
    (baseToBeatM - windDeltaPts / meterValue).toFixed(1),
  );
  const adjustedToBeatM = Number(
    (baseToBeatM - (gateBonusPts + windDeltaPts) / meterValue).toFixed(1),
  );

  const bonusValidAtToBeat = gateDelta >= 0 || adjustedToBeatM >= min95DistanceM;

  return {
    meterValue,
    min95DistanceM,
    gateBonusPts,
    windDeltaPts,
    adjustedToBeatM,
    toBeatWithoutGateBonusM,
    bonusValidAtToBeat,
  };
}

export interface WindFairnessSummary {
  bestHeadwind: SkiJumpingStandingRow | null;
  worstTailwind: SkiJumpingStandingRow | null;
  biggestClimber: { row: SkiJumpingStandingRow; gain: number } | null;
  fastestInrun: SkiJumpingStandingRow | null;
  bestStyle: SkiJumpingStandingRow | null;
  gatesUsed: number[];
}

export function computeWindFairnessAndMovers(rows: SkiJumpingStandingRow[]): WindFairnessSummary {
  const withWind = rows.filter((r) => r.windMs !== null);
  const bestHeadwind = withWind.length
    ? withWind.reduce((best, r) => ((r.windMs ?? -99) > (best.windMs ?? -99) ? r : best))
    : null;
  const worstTailwind = withWind.length
    ? withWind.reduce((worst, r) => ((r.windMs ?? 99) < (worst.windMs ?? 99) ? r : worst))
    : null;

  let biggestClimber: { row: SkiJumpingStandingRow; gain: number } | null = null;
  for (const r of rows) {
    const startRk = r.r1Rank ?? r.prevRank;
    if (startRk !== null && r.rank !== null) {
      const gain = startRk - r.rank;
      if (gain > 0 && (!biggestClimber || gain > biggestClimber.gain)) {
        biggestClimber = { row: r, gain };
      }
    }
  }

  const withSpeed = rows.filter((r) => r.speedKmh !== null);
  const fastestInrun = withSpeed.length
    ? withSpeed.reduce((best, r) => ((r.speedKmh ?? 0) > (best.speedKmh ?? 0) ? r : best))
    : null;

  const withJudge = rows.filter((r) => r.judgePts !== null);
  const bestStyle = withJudge.length
    ? withJudge.reduce((best, r) => ((r.judgePts ?? 0) > (best.judgePts ?? 0) ? r : best))
    : null;

  const gatesUsed = [...new Set(rows.map((r) => r.gate).filter((g): g is number => g !== null))].sort(
    (a, b) => a - b,
  );

  return {
    bestHeadwind,
    worstTailwind,
    biggestClimber,
    fastestInrun,
    bestStyle,
    gatesUsed,
  };
}

export interface KoDuelPair {
  duelNumber: number;
  jumperA: SkiJumpingStandingRow;
  jumperB: SkiJumpingStandingRow;
  winnerBib: number | null;
  loser: SkiJumpingStandingRow | null;
  marginPts: number | null;
  marginMeters: number | null;
}

export interface KoBoardData {
  duels: KoDuelPair[];
  luckyLosers: Array<{
    rank: number;
    row: SkiJumpingStandingRow;
    points: number;
    isQualified: boolean;
    gapToCutPts: number;
  }>;
  meterValue: number;
}

/**
 * Erstellt die Vierschanzentournee-K.O.-Duelle (Paarungen nach Startnummer: höchste vs. niedrigste)
 * sowie die Top-5-Lucky-Loser-Tabelle mit Cut-Linie und Rückstand in Metern!
 */
export function buildFourHillsKoBoard(rows: SkiJumpingStandingRow[], hillSize: number): KoBoardData {
  const meterValue = hillMeterValue(hillSize);
  if (rows.length < 2) {
    return { duels: [], luckyLosers: [], meterValue };
  }

  // Sortiere nach Startnummer (Quali-Rang / Bib): #1 vs #N, #2 vs #(N-1)
  const byBib = [...rows].sort((a, b) => a.bib - b.bib);
  const pairCount = Math.floor(byBib.length / 2);
  const duels: KoDuelPair[] = [];
  const losers: Array<{ row: SkiJumpingStandingRow; pts: number }> = [];

  for (let i = 0; i < pairCount; i++) {
    const a = byBib[i];
    const b = byBib[byBib.length - 1 - i];
    const ptsA = a.r1Pts ?? a.totalPts ?? 0;
    const ptsB = b.r1Pts ?? b.totalPts ?? 0;

    let winnerBib: number | null = null;
    let loser: SkiJumpingStandingRow | null = null;
    let marginPts: number | null = null;

    if (ptsA > 0 || ptsB > 0) {
      if (ptsA >= ptsB) {
        winnerBib = a.bib;
        loser = b;
        marginPts = Number((ptsA - ptsB).toFixed(1));
        losers.push({ row: b, pts: ptsB });
      } else {
        winnerBib = b.bib;
        loser = a;
        marginPts = Number((ptsB - ptsA).toFixed(1));
        losers.push({ row: a, pts: ptsA });
      }
    }

    duels.push({
      duelNumber: i + 1,
      jumperA: a,
      jumperB: b,
      winnerBib,
      loser,
      marginPts,
      marginMeters: marginPts !== null ? Number((marginPts / meterValue).toFixed(1)) : null,
    });
  }

  losers.sort((a, b) => b.pts - a.pts);
  const cutPts = losers[Math.min(4, losers.length - 1)]?.pts ?? 0;
  const luckyLosers = losers.slice(0, 10).map((item, idx) => ({
    rank: idx + 1,
    row: item.row,
    points: item.pts,
    isQualified: idx < 5,
    gapToCutPts: Number((item.pts - cutPts).toFixed(1)),
  }));

  return { duels, luckyLosers, meterValue };
}
