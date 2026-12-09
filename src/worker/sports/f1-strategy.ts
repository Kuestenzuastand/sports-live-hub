import type {
  F1DeltaPoint,
  F1Driver,
  F1LapSummary,
  F1PitStop,
  F1Stint,
  F1StrategyMetrics,
  F1TelemetryPoint,
  F1TimingRow,
  MiniSectorColor,
  TyreCompound,
} from "../../shared/formula1";

export function decodeMiniSectorCode(code: number | null | undefined): MiniSectorColor {
  switch (code) {
    case 2051:
      return "purple";
    case 2049:
      return "green";
    case 2048:
      return "yellow";
    case 2064:
      return "pit";
    default:
      return "none";
  }
}

export function decodeMiniSectors(codes: Array<number | null> | null | undefined): MiniSectorColor[] {
  if (!Array.isArray(codes)) return [];
  return codes.map((c) => decodeMiniSectorCode(c));
}

export function normalizeCompound(raw: string | null | undefined): TyreCompound {
  const upper = (raw ?? "").toUpperCase().trim();
  if (
    upper === "SOFT" ||
    upper === "MEDIUM" ||
    upper === "HARD" ||
    upper === "INTERMEDIATE" ||
    upper === "WET"
  ) {
    return upper;
  }
  return "UNKNOWN";
}

/**
 * Berechnet den durchschnittlichen Reifenabbau (Sekunden pro Runde) für den aktuellen Stint
 * mittels einfacher linearer Regression über saubere Runden (ohne Pit-Out und SC-Ausreißer).
 */
export function computeTyreDegradation(
  stintLaps: Array<{ lap: number; time: number; isPit: boolean }>,
): number | null {
  const clean = stintLaps.filter((l) => !l.isPit && Number.isFinite(l.time) && l.time > 40);
  if (clean.length < 4) return null;

  // Median bestimmen und Ausreißer (> Median + 4.5s, z. B. VSC/SC/Traffic) entfernen
  const sortedTimes = [...clean.map((c) => c.time)].sort((a, b) => a - b);
  const median = sortedTimes[Math.floor(sortedTimes.length / 2)];
  const filtered = clean.filter((l) => Math.abs(l.time - median) <= 4.5);
  if (filtered.length < 4) return null;

  const n = filtered.length;
  const meanX = filtered.reduce((acc, l) => acc + l.lap, 0) / n;
  const meanY = filtered.reduce((acc, l) => acc + l.time, 0) / n;

  let num = 0;
  let den = 0;
  for (const pt of filtered) {
    const dx = pt.lap - meanX;
    num += dx * (pt.time - meanY);
    den += dx * dx;
  }
  if (den === 0) return null;
  // Begrenze auf realistischen Bereich (-0.3 bis +0.8 s/Runde)
  const slope = Math.max(-0.3, Math.min(0.8, num / den));
  return Number(slope.toFixed(3));
}

/**
 * Schätzt streckenspezifischen Boxenstopp-Zeitverlust aus den bisherigen Pit-Stops (Fallback 21.5s / 12.5s VSC).
 */
export function estimatePitLoss(pits: F1PitStop[]): { normalSec: number; vscSec: number } {
  const valid = pits
    .map((p) => p.laneDuration ?? p.pitDuration)
    .filter((d): d is number => typeof d === "number" && d >= 15 && d <= 32);

  if (valid.length === 0) {
    return { normalSec: 21.5, vscSec: 12.5 };
  }
  valid.sort((a, b) => a - b);
  const median = valid[Math.floor(valid.length / 2)];
  return {
    normalSec: Number(median.toFixed(1)),
    vscSec: Number((median * 0.58).toFixed(1)),
  };
}

export function formatGap(sec: number | null, isLeader: boolean): string {
  if (isLeader) return "LEADER";
  if (sec === null || !Number.isFinite(sec)) return "—";
  if (sec < 0) return "—";
  return `+${sec.toFixed(3)}s`;
}

/**
 * Berechnet für alle Fahrer in einer Runde den vollständigen Timing- & Strategie-Snapshot
 * inklusive Pit-Window-Rejoin-Position, Clean-Air-Erkennung und Undercut-Warnungen.
 */
export function buildTimingAndStrategy(params: {
  drivers: F1Driver[];
  laps: F1LapSummary[];
  stints: F1Stint[];
  pits: F1PitStop[];
  selectedLap: number;
  pitLossNormalSec: number;
  pitLossVscSec: number;
}): F1TimingRow[] {
  const { drivers, laps, stints, pits, selectedLap, pitLossNormalSec, pitLossVscSec } = params;

  const lapsByDriver = new Map<number, F1LapSummary[]>();
  for (const l of laps) {
    if (l.lapNumber > selectedLap) continue;
    const arr = lapsByDriver.get(l.driverNumber) ?? [];
    arr.push(l);
    lapsByDriver.set(l.driverNumber, arr);
  }

  // Kumulierte Rennzeit pro Fahrer bis selectedLap berechnen (für exakte Positions- & Gap-Berechnung)
  interface DriverProgress {
    driver: F1Driver;
    completedLaps: number;
    cumulativeTimeSec: number;
    lastLap: F1LapSummary | null;
    bestLapDuration: number | null;
    driverLaps: F1LapSummary[];
    driverStints: F1Stint[];
    driverPits: F1PitStop[];
  }

  const progressList: DriverProgress[] = [];
  for (const driver of drivers) {
    const dLaps = (lapsByDriver.get(driver.driverNumber) ?? []).sort(
      (a, b) => a.lapNumber - b.lapNumber,
    );
    if (dLaps.length === 0) continue;

    let cumSec = 0;
    let bestLap: number | null = null;
    for (const l of dLaps) {
      const dur = l.lapDuration ?? (l.durationS1 && l.durationS2 && l.durationS3
        ? l.durationS1 + l.durationS2 + l.durationS3
        : null);
      if (dur && dur > 0) {
        cumSec += dur;
        if (!l.isPitOutLap && (bestLap === null || dur < bestLap)) {
          bestLap = dur;
        }
      } else {
        // Fallback für Runde 1 ohne lap_duration (OpenF1 liefert auf Lap 1 oft null)
        cumSec += 95;
      }
    }

    const dStints = stints
      .filter((s) => s.driverNumber === driver.driverNumber && s.lapStart <= selectedLap)
      .sort((a, b) => a.stintNumber - b.stintNumber);
    const dPits = pits.filter(
      (p) => p.driverNumber === driver.driverNumber && p.lapNumber <= selectedLap,
    );

    progressList.push({
      driver,
      completedLaps: dLaps[dLaps.length - 1].lapNumber,
      cumulativeTimeSec: cumSec,
      lastLap: dLaps[dLaps.length - 1],
      bestLapDuration: bestLap,
      driverLaps: dLaps,
      driverStints: dStints,
      driverPits: dPits,
    });
  }

  // Sortierung: meiste absolvierte Runden, dann kleinste kumulierte Zeit
  progressList.sort((a, b) => {
    if (b.completedLaps !== a.completedLaps) return b.completedLaps - a.completedLaps;
    return a.cumulativeTimeSec - b.cumulativeTimeSec;
  });

  if (progressList.length === 0) return [];

  const leader = progressList[0];

  // Basis-Gaps berechnen
  const gaps = progressList.map((p, idx) => {
    const lapDiff = leader.completedLaps - p.completedLaps;
    const gapToLeader =
      idx === 0
        ? 0
        : lapDiff > 0
          ? null
          : Number((p.cumulativeTimeSec - leader.cumulativeTimeSec).toFixed(3));
    const prev = idx > 0 ? progressList[idx - 1] : null;
    const interval =
      idx === 0 || !prev || prev.completedLaps !== p.completedLaps
        ? null
        : Number((p.cumulativeTimeSec - prev.cumulativeTimeSec).toFixed(3));
    return {
      lapDiff,
      gapToLeader,
      interval,
      gapText:
        idx === 0
          ? "LEADER"
          : lapDiff > 0
            ? `+${lapDiff} Lap${lapDiff > 1 ? "s" : ""}`
            : formatGap(gapToLeader, false),
      intervalText:
        idx === 0
          ? "—"
          : prev && prev.completedLaps !== p.completedLaps
            ? `+${prev.completedLaps - p.completedLaps}L`
            : formatGap(interval, false),
    };
  });

  // Pit-Window-Rejoin-Projektion für einen gegebenen Zeitverlust
  function projectRejoin(
    driverIdx: number,
    pitLossSec: number,
  ): {
    rejoinPos: number | null;
    gapAhead: number | null;
    gapBehind: number | null;
    cleanAir: boolean;
  } {
    const ownGap = gaps[driverIdx].gapToLeader;
    if (ownGap === null) {
      return { rejoinPos: null, gapAhead: null, gapBehind: null, cleanAir: false };
    }
    const targetGap = ownGap + pitLossSec;
    // Andere Fahrer in derselben Runde (ohne aktuellen Fahrer)
    const others = progressList
      .map((_, i) => ({ i, g: gaps[i].gapToLeader }))
      .filter((x): x is { i: number; g: number } => x.i !== driverIdx && x.g !== null)
      .sort((a, b) => a.g - b.g);

    let carsAhead = 0;
    let closestAheadGap: number | null = null;
    let closestBehindGap: number | null = null;

    for (const o of others) {
      if (o.g <= targetGap) {
        carsAhead += 1;
        closestAheadGap = Number((targetGap - o.g).toFixed(2));
      } else if (closestBehindGap === null) {
        closestBehindGap = Number((o.g - targetGap).toFixed(2));
      }
    }

    const rejoinPos = carsAhead + 1;
    const cleanAir = (closestAheadGap === null || closestAheadGap >= 2.2);
    return {
      rejoinPos,
      gapAhead: closestAheadGap,
      gapBehind: closestBehindGap,
      cleanAir,
    };
  }

  return progressList.map((p, idx) => {
    const currentStint = p.driverStints[p.driverStints.length - 1];
    const currentCompound: TyreCompound = currentStint?.compound ?? "UNKNOWN";
    const tyreAgeLaps = currentStint
      ? Math.max(0, selectedLap - currentStint.lapStart + currentStint.tyreAgeAtStart)
      : 0;

    // Reifenabbau im aktuellen Stint
    const stintLapSeries = currentStint
      ? p.driverLaps
          .filter((l) => l.lapNumber >= currentStint.lapStart && l.lapDuration !== null)
          .map((l) => ({ lap: l.lapNumber, time: l.lapDuration as number, isPit: l.isPitOutLap }))
      : [];
    const degSecPerLap = computeTyreDegradation(stintLapSeries);

    const normalProj = projectRejoin(idx, pitLossNormalSec);
    const vscProj = projectRejoin(idx, pitLossVscSec);

    // Undercut-Gefahr: Fahrer direkt dahinter (<= 2.6s) mit älteren Reifen (>= 8 Runden)
    const undercutThreatFrom: string[] = [];
    const ownGap = gaps[idx].gapToLeader;
    if (ownGap !== null) {
      for (let j = idx + 1; j < Math.min(progressList.length, idx + 4); j++) {
        const gBehind = gaps[j].gapToLeader;
        if (gBehind !== null && gBehind - ownGap <= 2.8) {
          undercutThreatFrom.push(progressList[j].driver.acronym);
        }
      }
    }

    const undercutTargetAhead =
      idx > 0 && gaps[idx].interval !== null && (gaps[idx].interval as number) <= 2.8
        ? progressList[idx - 1].driver.acronym
        : null;

    const strategy: F1StrategyMetrics = {
      currentCompound,
      tyreAgeLaps,
      stintCount: p.driverStints.length,
      degSecPerLap,
      predictedRejoinPosNormal: normalProj.rejoinPos,
      predictedRejoinPosVsc: vscProj.rejoinPos,
      rejoinGapAheadNormal: normalProj.gapAhead,
      rejoinGapBehindNormal: normalProj.gapBehind,
      cleanAirNormal: normalProj.cleanAir,
      cleanAirVsc: vscProj.cleanAir,
      undercutThreatFrom,
      undercutTargetAhead,
    };

    const last = p.lastLap;
    const inPit = Boolean(
      last &&
        (last.isPitOutLap ||
          p.driverPits.some((pit) => pit.lapNumber === selectedLap)),
    );

    return {
      position: idx + 1,
      driver: p.driver,
      lapNumber: p.completedLaps,
      gapToLeaderSec: gaps[idx].gapToLeader,
      gapToLeaderText: gaps[idx].gapText,
      intervalSec: gaps[idx].interval,
      intervalText: gaps[idx].intervalText,
      lastLapDuration: last?.lapDuration ?? null,
      bestLapDuration: p.bestLapDuration,
      s1: last?.durationS1 ?? null,
      s2: last?.durationS2 ?? null,
      s3: last?.durationS3 ?? null,
      speedTrap: last?.stSpeed ?? last?.i2Speed ?? null,
      segmentsS1: last?.segmentsS1 ?? [],
      segmentsS2: last?.segmentsS2 ?? [],
      segmentsS3: last?.segmentsS3 ?? [],
      inPit,
      stints: p.driverStints,
      pitCount: p.driverPits.length,
      strategy,
    };
  });
}

export interface RawCarDataSample {
  date: string;
  speed: number;
  throttle: number;
  brake: number;
  n_gear: number;
  rpm: number;
  drs: number;
}

/**
 * Integriert die Geschwindigkeit über die Zeit, um rohe OpenF1 car_data-Samples
 * sauber auf eine gemeinsame Distanz-Achse (0..100%) abzubilden.
 */
export function normalizeTelemetryLap(
  samples: RawCarDataSample[],
  maxPoints = 220,
): F1TelemetryPoint[] {
  if (samples.length < 2) return [];

  const sorted = [...samples].sort(
    (a, b) => Date.parse(a.date) - Date.parse(b.date),
  );
  const t0 = Date.parse(sorted[0].date);

  const rawPoints: F1TelemetryPoint[] = [];
  let distM = 0;
  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    const tMs = Date.parse(s.date);
    const timeSec = Math.max(0, (tMs - t0) / 1000);
    if (i > 0) {
      const prev = sorted[i - 1];
      const dtSec = Math.max(0, (tMs - Date.parse(prev.date)) / 1000);
      const avgSpeedMs = ((s.speed + prev.speed) / 2) / 3.6;
      distM += avgSpeedMs * dtSec;
    }
    rawPoints.push({
      distPct: 0,
      distM: Number(distM.toFixed(1)),
      timeSec: Number(timeSec.toFixed(3)),
      speed: s.speed ?? 0,
      throttle: s.throttle ?? 0,
      brake: s.brake > 0 ? 100 : 0,
      gear: s.n_gear ?? 0,
      rpm: s.rpm ?? 0,
      drs: s.drs ?? 0,
    });
  }

  const totalDist = Math.max(1, rawPoints[rawPoints.length - 1].distM);
  for (const pt of rawPoints) {
    pt.distPct = Number(((pt.distM / totalDist) * 100).toFixed(2));
  }

  if (rawPoints.length <= maxPoints) return rawPoints;

  // Gleichmäßiges Downsampling für flüssiges SVG-Rendering
  const step = (rawPoints.length - 1) / (maxPoints - 1);
  const sampled: F1TelemetryPoint[] = [];
  for (let i = 0; i < maxPoints; i++) {
    sampled.push(rawPoints[Math.round(i * step)]);
  }
  return sampled;
}

/**
 * Berechnet die Zeitdelta-Kurve (Δt = timeB - timeA) entlang der normierten Distanz (0..100%).
 * Positiv = Fahrer A ist an dieser Stelle schneller als Fahrer B.
 */
export function computeDeltaSeries(
  pointsA: F1TelemetryPoint[],
  pointsB: F1TelemetryPoint[],
  steps = 100,
): F1DeltaPoint[] {
  if (pointsA.length < 2 || pointsB.length < 2) return [];

  function interpolateTime(pts: F1TelemetryPoint[], pct: number): { t: number; d: number } {
    if (pct <= pts[0].distPct) return { t: pts[0].timeSec, d: pts[0].distM };
    const last = pts[pts.length - 1];
    if (pct >= last.distPct) return { t: last.timeSec, d: last.distM };

    let lo = 0;
    let hi = pts.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].distPct <= pct) lo = mid;
      else hi = mid;
    }
    const p1 = pts[lo];
    const p2 = pts[hi];
    const span = Math.max(1e-6, p2.distPct - p1.distPct);
    const ratio = (pct - p1.distPct) / span;
    return {
      t: p1.timeSec + ratio * (p2.timeSec - p1.timeSec),
      d: p1.distM + ratio * (p2.distM - p1.distM),
    };
  }

  const out: F1DeltaPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const pct = (i / steps) * 100;
    const a = interpolateTime(pointsA, pct);
    const b = interpolateTime(pointsB, pct);
    out.push({
      distPct: Number(pct.toFixed(1)),
      distM: Number(a.d.toFixed(0)),
      deltaSec: Number((b.t - a.t).toFixed(3)),
    });
  }
  return out;
}
