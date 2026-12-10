import type {
  F1SessionOverviewPayload,
  F1TimingRow,
  F1TrackPoint,
  TyreCompound,
} from "../../../shared/formula1";

export interface GapEvolutionPoint {
  lap: number;
  /** Positiv = Fahrer A liegt vor Fahrer B (Sekunden); Negativ = Fahrer B liegt vorn */
  gapSec: number;
  lapTimeA: number;
  lapTimeB: number;
  compoundA: TyreCompound;
  compoundB: TyreCompound;
  pitA: boolean;
  pitB: boolean;
}

export interface GapEvolutionResult {
  points: GapEvolutionPoint[];
  latestGapSec: number | null;
  /** Veränderung über die letzten bis zu 5 Runden (negativ = Abstand schrumpft) */
  closingRatePerLap: number | null;
  inDrsRange: boolean;
}

/**
 * Berechnet den kumulativen Zeitabstand Runde für Runde zwischen zwei Fahrern
 * direkt aus den bereits geladenen OpenF1-Rundenzeiten (0 zusätzliche API-Calls!).
 */
export function computeGapEvolution(
  lapTimesByDriver: F1SessionOverviewPayload["lapTimesByDriver"],
  driverA: number,
  driverB: number,
  maxLap: number,
): GapEvolutionResult {
  const listA = (lapTimesByDriver[driverA] ?? []).filter((l) => l.lap <= maxLap);
  const listB = (lapTimesByDriver[driverB] ?? []).filter((l) => l.lap <= maxLap);

  const mapA = new Map(listA.map((l) => [l.lap, l]));
  const mapB = new Map(listB.map((l) => [l.lap, l]));

  let cumA = 0;
  let cumB = 0;
  const points: GapEvolutionPoint[] = [];

  for (let lap = 1; lap <= maxLap; lap++) {
    const a = mapA.get(lap);
    const b = mapB.get(lap);
    if (!a || !b) continue;
    cumA += a.time;
    cumB += b.time;
    // Positiv wenn A vor B liegt (cumB - cumA > 0)
    const gapSec = Number((cumB - cumA).toFixed(2));
    points.push({
      lap,
      gapSec,
      lapTimeA: a.time,
      lapTimeB: b.time,
      compoundA: a.compound,
      compoundB: b.compound,
      pitA: a.isPit,
      pitB: b.isPit,
    });
  }

  const latestGapSec = points.length > 0 ? points[points.length - 1].gapSec : null;
  let closingRatePerLap: number | null = null;
  if (points.length >= 3) {
    const windowSize = Math.min(5, points.length - 1);
    const prev = points[points.length - 1 - windowSize];
    const curr = points[points.length - 1];
    closingRatePerLap = Number(
      ((Math.abs(curr.gapSec) - Math.abs(prev.gapSec)) / windowSize).toFixed(3),
    );
  }

  return {
    points,
    latestGapSec,
    closingRatePerLap,
    inDrsRange: latestGapSec !== null && Math.abs(latestGapSec) <= 1.0,
  };
}

export interface DrsStatus {
  inDrs: boolean;
  trainLength: number;
  trainLeaderAcronym: string | null;
}

/**
 * Erkennt alle Fahrer im DRS-Fenster (<= 1.0s) sowie DRS-Züge (3+ Autos hintereinander <= 1.0s).
 */
export function computeDrsStatusMap(rows: F1TimingRow[]): Map<number, DrsStatus> {
  const result = new Map<number, DrsStatus>();
  const sorted = [...rows].sort((a, b) => a.position - b.position);

  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (
      j < sorted.length &&
      sorted[j].intervalSec !== null &&
      (sorted[j].intervalSec as number) <= 1.0 &&
      !sorted[j].inPit
    ) {
      j++;
    }
    const chainLen = j - i;
    const leaderAcr = sorted[i].driver.acronym;
    for (let k = i; k < j; k++) {
      const r = sorted[k];
      const inDrs = k > i && r.intervalSec !== null && r.intervalSec <= 1.0 && !r.inPit;
      result.set(r.driver.driverNumber, {
        inDrs,
        trainLength: chainLen >= 3 ? chainLen : 0,
        trainLeaderAcronym: chainLen >= 3 ? leaderAcr : null,
      });
    }
    i = j;
  }

  return result;
}

/**
 * Berechnet die geschätzte Position des "Pit-Exit-Ghosts" auf der SVG-Streckenkontur,
 * indem ausgehend von der aktuellen Fahrzeugposition um (pitLossSec / avgLapSec)
 * der geschlossenen Streckenlänge rückwärts interpoliert wird.
 */
export function computePitExitGhostOnTrack(
  outline: F1TrackPoint[],
  carPos: F1TrackPoint,
  avgLapSec: number,
  pitLossSec: number,
): F1TrackPoint | null {
  if (outline.length < 6 || avgLapSec <= 20) return null;

  // Nächsten Punkt auf der Streckenkontur finden
  let nearestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const dx = outline[i].x - carPos.x;
    const dy = outline[i].y - carPos.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      nearestIdx = i;
    }
  }

  // Kumulative Bogenlänge der geschlossenen Schleife berechnen
  const n = outline.length;
  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < n; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    segLens.push(len);
    totalLen += len;
  }
  if (totalLen <= 0) return outline[nearestIdx];

  const backFraction = Math.min(0.95, Math.max(0.02, pitLossSec / avgLapSec));
  let remaining = backFraction * totalLen;

  let idx = nearestIdx;
  while (remaining > 0) {
    const prevIdx = (idx - 1 + n) % n;
    const seg = segLens[prevIdx];
    if (seg >= remaining && seg > 0) {
      const t = remaining / seg;
      const cur = outline[idx];
      const prev = outline[prevIdx];
      return {
        x: Number((cur.x + (prev.x - cur.x) * t).toFixed(1)),
        y: Number((cur.y + (prev.y - cur.y) * t).toFixed(1)),
      };
    }
    remaining -= seg;
    idx = prevIdx;
  }

  return outline[idx];
}

export function isQualifyingSession(sessionName: string, sessionType: string): boolean {
  const s = `${sessionName} ${sessionType}`.toLowerCase();
  return s.includes("qualifying") || s.includes("shootout");
}
