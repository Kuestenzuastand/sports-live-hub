import type {
  OverallWcEntry,
  SkiJumpingLivePayload,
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
  competitorId: string | null;
  basePoints: number;
  liveRaceRank: number | null;
  liveRacePoints: number;
  projectedPoints: number;
  gapToYellow: number;
}

/**
 * Berechnet die Live-Hochrechnung für das Virtuelle Gelbe Trikot (alle gelisteten FIS-Springer!).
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
      competitorId: string | null;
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
      competitorId: s.competitorId ?? null,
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
        competitorId: null,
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

  list.sort((a, b) => b.projectedPoints - a.projectedPoints || (a.baseRank ?? 999) - (b.baseRank ?? 999));

  const leaderPts = list[0]?.projectedPoints ?? 0;

  return list.map((item, idx) => {
    const projectedRank = idx + 1;
    const rankDelta = item.baseRank !== null ? item.baseRank - projectedRank : null;
    return {
      projectedRank,
      baseRank: item.baseRank,
      rankDelta,
      name: item.name,
      nation: item.nation,
      competitorId: item.competitorId,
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

export interface FavoriteQueueEntry {
  bib: number;
  name: string;
  nation: string;
  /** 0 = aktuell am Balken, 1 = als Nächstes, 2+ = in X Springern */
  jumpersAhead: number;
  estMinutes: number;
}

/**
 * Ermittelt für markierte/favorisierte Springer, wie viele Starter noch vor ihnen dran sind
 * und schätzt die Wartezeit (~50 Sek. pro Springer).
 */
export function computeFavoriteQueue(
  data: SkiJumpingLivePayload,
  isMarked: (name: string) => boolean,
): FavoriteQueueEntry[] {
  const result: FavoriteQueueEntry[] = [];
  const seen = new Set<string>();

  if (data.currentJumper && data.isLiveActive && isMarked(data.currentJumper.name)) {
    const key = normalizeAthleteKey(data.currentJumper.name);
    seen.add(key);
    result.push({
      bib: data.currentJumper.bib ?? 0,
      name: data.currentJumper.name,
      nation: data.currentJumper.nation,
      jumpersAhead: 0,
      estMinutes: 0,
    });
  }

  // nextJumpers enthält die geordnete Startreihenfolge der kommenden Springer
  data.nextJumpers.forEach((nj, idx) => {
    const key = normalizeAthleteKey(nj.name);
    if (seen.has(key) || !isMarked(nj.name)) return;
    seen.add(key);
    const ahead = idx + 1;
    result.push({
      bib: nj.bib,
      name: nj.name,
      nation: nj.nation,
      jumpersAhead: ahead,
      estMinutes: Math.max(1, Math.round(ahead * 0.85)),
    });
  });

  return result.sort((a, b) => a.jumpersAhead - b.jumpersAhead);
}

export interface Top30CutInfo {
  active: boolean;
  cutRank: number;
  cutPoints: number | null;
  remainingToJump: number;
  lockedBibs: Set<number>;
}

/**
 * Berechnet für den 1. Durchgang (oder Quali) die Top-30-Final-Cut-Linie
 * sowie welche Springer rechnerisch schon sicher im 2. Durchgang ("Q") sind.
 */
export function computeTop30FinalCut(
  rows: SkiJumpingStandingRow[],
  startlistCount: number,
  isLiveActive: boolean,
): Top30CutInfo {
  const cutRank = 30;
  const hasRound2 = rows.some((r) => r.r2Dist !== null);
  const totalField = Math.max(startlistCount, rows.length);
  const active = !hasRound2 && totalField > 30;

  const ranked = rows
    .filter((r) => r.rank !== null && r.totalPts !== null)
    .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));

  const remainingToJump = isLiveActive ? Math.max(0, totalField - ranked.length) : 0;
  const cutRow = ranked.find((r) => (r.rank ?? 999) >= cutRank) ?? null;
  const cutPoints = cutRow?.totalPts ?? null;

  const lockedBibs = new Set<number>();
  if (active) {
    for (const r of ranked) {
      if (r.rank !== null && r.rank + remainingToJump <= cutRank) {
        lockedBibs.add(r.bib);
      }
    }
  }

  return {
    active,
    cutRank,
    cutPoints,
    remainingToJump,
    lockedBibs,
  };
}

export interface InrunWindPoint {
  bib: number;
  name: string;
  nation: string;
  speedKmh: number | null;
  windMs: number | null;
  distM: number | null;
}

export interface InrunWindTrendResult {
  points: InrunWindPoint[];
  speedDeltaKmh: number | null;
  windDeltaMs: number | null;
  speedSummary: string;
  windSummary: string;
}

/**
 * Analysiert den Verlauf von Anlaufgeschwindigkeit & Wind über die Startreihenfolge,
 * um sofort zu erkennen, ob die Spur langsamer wird oder der Wind dreht.
 */
export function computeInrunWindTrend(rows: SkiJumpingStandingRow[]): InrunWindTrendResult {
  const ordered = [...rows]
    .filter((r) => r.speedKmh !== null || r.windMs !== null)
    .sort((a, b) => a.bib - b.bib)
    .slice(-28);

  const points: InrunWindPoint[] = ordered.map((r) => ({
    bib: r.bib,
    name: r.name,
    nation: r.nation,
    speedKmh: r.speedKmh,
    windMs: r.windMs,
    distM: r.r2Dist ?? r.r1Dist,
  }));

  const speeds = points.map((p) => p.speedKmh).filter((v): v is number => v !== null);
  const winds = points.map((p) => p.windMs).filter((v): v is number => v !== null);

  let speedDeltaKmh: number | null = null;
  let speedSummary = "Zu wenig Daten";
  if (speeds.length >= 6) {
    const mid = Math.floor(speeds.length / 2);
    const avg1 = speeds.slice(0, mid).reduce((s, v) => s + v, 0) / mid;
    const avg2 = speeds.slice(mid).reduce((s, v) => s + v, 0) / (speeds.length - mid);
    speedDeltaKmh = Number((avg2 - avg1).toFixed(2));
    if (speedDeltaKmh <= -0.25) speedSummary = `Spur wird langsamer (${speedDeltaKmh} km/h)`;
    else if (speedDeltaKmh >= 0.25) speedSummary = `Spur wird schneller (+${speedDeltaKmh} km/h)`;
    else speedSummary = "Anlaufspur stabil";
  }

  let windDeltaMs: number | null = null;
  let windSummary = "Zu wenig Daten";
  if (winds.length >= 6) {
    const mid = Math.floor(winds.length / 2);
    const avg1 = winds.slice(0, mid).reduce((s, v) => s + v, 0) / mid;
    const avg2 = winds.slice(mid).reduce((s, v) => s + v, 0) / (winds.length - mid);
    windDeltaMs = Number((avg2 - avg1).toFixed(2));
    if (windDeltaMs >= 0.2) windSummary = `Aufwind nimmt zu (+${windDeltaMs} m/s)`;
    else if (windDeltaMs <= -0.2) windSummary = `Rückenwind nimmt zu (${windDeltaMs} m/s)`;
    else windSummary = "Windbedingungen konstant";
  }

  return { points, speedDeltaKmh, windDeltaMs, speedSummary, windSummary };
}

export interface NationTeamRow {
  nation: string;
  athletes: SkiJumpingStandingRow[];
  top4Points: number;
  top2Points: number;
  avgPoints: number;
  bestRank: number | null;
  gapMetersTop4: number;
}

/**
 * Aggregiert Nationen- & Team-/Super-Team-Zwischenstände aus dem aktuellen Feld.
 */
export function computeNationsTeamStandings(
  rows: SkiJumpingStandingRow[],
  hillSize: number,
): NationTeamRow[] {
  const meterVal = hillMeterValue(hillSize);
  const grouped = new Map<string, SkiJumpingStandingRow[]>();

  for (const r of rows) {
    if (!r.nation) continue;
    const list = grouped.get(r.nation) ?? [];
    list.push(r);
    grouped.set(r.nation, list);
  }

  const raw: Omit<NationTeamRow, "gapMetersTop4">[] = [];
  for (const [nation, list] of grouped.entries()) {
    const sorted = [...list].sort((a, b) => (b.totalPts ?? 0) - (a.totalPts ?? 0));
    const scored = sorted.filter((x) => x.totalPts !== null);
    const top4Points = Number(
      scored
        .slice(0, 4)
        .reduce((s, x) => s + (x.totalPts ?? 0), 0)
        .toFixed(1),
    );
    const top2Points = Number(
      scored
        .slice(0, 2)
        .reduce((s, x) => s + (x.totalPts ?? 0), 0)
        .toFixed(1),
    );
    const avgPoints =
      scored.length > 0
        ? Number((scored.reduce((s, x) => s + (x.totalPts ?? 0), 0) / scored.length).toFixed(1))
        : 0;
    const bestRank = sorted.reduce<number | null>(
      (best, r) => (r.rank !== null && (best === null || r.rank < best) ? r.rank : best),
      null,
    );
    raw.push({ nation, athletes: sorted, top4Points, top2Points, avgPoints, bestRank });
  }

  raw.sort((a, b) => b.top4Points - a.top4Points || b.top2Points - a.top2Points);
  const leaderPts = raw[0]?.top4Points ?? 0;

  return raw.map((item) => ({
    ...item,
    gapMetersTop4: Number(((leaderPts - item.top4Points) / meterVal).toFixed(1)),
  }));
}
