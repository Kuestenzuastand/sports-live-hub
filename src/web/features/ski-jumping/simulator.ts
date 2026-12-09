import type {
  SkiJumpingLivePayload,
  StartLightStatus,
  WindSensorReading,
} from "../../../shared/ski-jumping";

/**
 * Erzeugt einen realistischen Live-Simulations-Tick auf Basis echter FIS-Daten,
 * damit Schanze, 5 Windmesser-Sektoren, Startampel, Gate-Wechsel, To-Beat-Linie
 * und „Als Nächstes“-Warteschlange auch außerhalb laufender Springen testbar sind.
 */
export function buildSimulatedSkiJumpingTick(
  base: SkiJumpingLivePayload,
  tick: number,
  overrideHillSize?: number,
  overrideKPoint?: number,
): SkiJumpingLivePayload {
  const pool =
    base.standings.length >= 6
      ? base.standings
      : [
          { bib: 45, name: "Stephan Embacher", nation: "AUT", r1Dist: 135.5, r1Pts: 146.2, r1Rank: 1, r2Dist: null, r2Pts: null, speedKmh: 91.8, windMs: 0.65, windComp: -6.8, gate: 14, gateComp: 0, judgePts: 55.5, distPts: 87.9, totalPts: 146.2, diff: 0, rank: 1, prevRank: 1 },
          { bib: 44, name: "Jan Hoerl", nation: "AUT", r1Dist: 134.0, r1Pts: 143.8, r1Rank: 2, r2Dist: null, r2Pts: null, speedKmh: 91.6, windMs: 0.42, windComp: -4.4, gate: 14, gateComp: 0, judgePts: 54.5, distPts: 85.2, totalPts: 143.8, diff: -2.4, rank: 2, prevRank: 2 },
          { bib: 43, name: "Anze Lanisek", nation: "SLO", r1Dist: 133.0, r1Pts: 141.5, r1Rank: 3, r2Dist: null, r2Pts: null, speedKmh: 91.4, windMs: -0.18, windComp: 2.2, gate: 14, gateComp: 0, judgePts: 54.0, distPts: 83.4, totalPts: 141.5, diff: -4.7, rank: 3, prevRank: 3 },
          { bib: 42, name: "Andreas Wellinger", nation: "GER", r1Dist: 132.5, r1Pts: 140.1, r1Rank: 4, r2Dist: null, r2Pts: null, speedKmh: 91.9, windMs: 0.88, windComp: -9.2, gate: 14, gateComp: 0, judgePts: 54.5, distPts: 82.5, totalPts: 140.1, diff: -6.1, rank: 4, prevRank: 5 },
          { bib: 41, name: "Marius Lindvik", nation: "NOR", r1Dist: 131.5, r1Pts: 138.9, r1Rank: 5, r2Dist: null, r2Pts: null, speedKmh: 91.5, windMs: 0.25, windComp: -2.6, gate: 14, gateComp: 0, judgePts: 53.5, distPts: 80.7, totalPts: 138.9, diff: -7.3, rank: 5, prevRank: 4 },
          { bib: 40, name: "Ryoyu Kobayashi", nation: "JPN", r1Dist: 131.0, r1Pts: 137.4, r1Rank: 6, r2Dist: null, r2Pts: null, speedKmh: 91.3, windMs: -0.35, windComp: 4.1, gate: 14, gateComp: 0, judgePts: 54.0, distPts: 79.8, totalPts: 137.4, diff: -8.8, rank: 6, prevRank: 6 },
        ];

  // Alle 5 Ticks rückt der nächste Springer auf den Balken
  const jumperIdx = Math.floor(tick / 5) % pool.length;
  const phase = tick % 5; // 0: yellow, 1: red (wind), 2: yellow, 3: green (go!), 4: green (in flight/landed)
  const active = pool[jumperIdx];

  const baseWind = active.windMs ?? 0.35;
  const gustWave = Math.sin(tick * 0.85) * 0.65;
  const windPause = phase === 1;
  const centerWind = windPause ? -1.75 : Number((baseWind + gustWave).toFixed(2));

  const sensorDefs = [
    { id: 1, label: "Tisch", positionPct: 0.12, offset: -0.18 },
    { id: 2, label: "Oberhang", positionPct: 0.32, offset: 0.12 },
    { id: 3, label: "K-Punkt", positionPct: 0.52, offset: 0.26 },
    { id: 4, label: "Aufsprung", positionPct: 0.72, offset: -0.08 },
    { id: 5, label: "Auslauf", positionPct: 0.92, offset: -0.24 },
  ];

  const windSensors: WindSensorReading[] = sensorDefs.map((s, idx) => {
    const ripple = Math.cos(tick * 1.1 + idx * 0.9) * 0.28;
    const speedMs = Number((centerWind + s.offset + ripple).toFixed(2));
    const direction: WindSensorReading["direction"] =
      speedMs > 0.12 ? "headwind" : speedMs < -0.12 ? "tailwind" : "calm";
    return {
      id: s.id,
      label: s.label,
      positionPct: s.positionPct,
      speedMs,
      direction,
      isEstimated: false,
    };
  });

  const avgWind = Number(
    (windSensors.reduce((acc, s) => acc + s.speedMs, 0) / windSensors.length).toFixed(2),
  );
  const windComp = Number((-avgWind * 10.8).toFixed(1));
  const light: StartLightStatus =
    phase === 1 ? "red" : phase >= 3 ? "green" : "yellow";

  const effHs = overrideHillSize ?? base.hillSize;
  const effK = overrideKPoint ?? base.kPoint;
  const gate = (active.gate ?? 16) + (avgWind > 1.1 ? -1 : 0);
  const toBeatMeters = Number(
    Math.min(
      effHs + 5,
      Math.max(effK - 4, effK + (effHs - effK) * 0.72 - avgWind * 4.5),
    ).toFixed(1),
  );

  const nextJumpers = [1, 2, 3].map((offset) => {
    const item = pool[(jumperIdx + offset) % pool.length];
    return {
      bib: item.bib,
      name: item.name,
      nation: item.nation,
      currentRank: item.rank,
      r1Points: item.r1Pts,
    };
  });

  const statusText =
    light === "red"
      ? "Wind außerhalb Korridor – Jury hält Start an"
      : light === "yellow"
        ? "Auf dem Balken – Windfenster wird geprüft"
        : phase === 3
          ? "GRÜN! Startfreigabe erteilt"
          : `Im Flug! Zielmarke ${toBeatMeters.toFixed(1)} m`;

  return {
    ...base,
    isLiveActive: true,
    roundHeader: "Live-Simulation · Finaldurchgang",
    currentJumper: {
      bib: active.bib,
      name: active.name,
      nation: active.nation,
      light,
      gate,
      toBeatMeters,
      windMs: avgWind,
      windComp,
      speedKmh: phase === 4 ? (active.speedKmh ?? 91.5) : null,
      currentRank: active.rank,
      lastDistM: active.r1Dist,
      statusText,
    },
    nextJumpers,
    windAverageMs: avgWind,
    windSensors,
    fetchedAt: new Date().toISOString(),
  };
}
