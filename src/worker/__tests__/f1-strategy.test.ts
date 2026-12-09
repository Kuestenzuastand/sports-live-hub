import { describe, expect, it } from "vitest";
import type { F1Driver, F1LapSummary, F1Stint } from "../../shared/formula1";
import {
  buildTimingAndStrategy,
  computeDeltaSeries,
  computeTyreDegradation,
  decodeMiniSectors,
  normalizeTelemetryLap,
} from "../sports/f1-strategy";

describe("Formula 1 strategy, mini-sectors & telemetry math", () => {
  it("decodes OpenF1 mini-sector codes accurately", () => {
    expect(decodeMiniSectors([null, 2051, 2049, 2048, 2064])).toEqual([
      "none",
      "purple",
      "green",
      "yellow",
      "pit",
    ]);
  });

  it("computes tyre degradation slope ignoring pit-out and SC outliers", () => {
    const laps = [
      { lap: 1, time: 112.0, isPit: true },
      { lap: 2, time: 90.0, isPit: false },
      { lap: 3, time: 90.1, isPit: false },
      { lap: 4, time: 90.2, isPit: false },
      { lap: 5, time: 118.5, isPit: false }, // SC outlier
      { lap: 6, time: 90.4, isPit: false },
      { lap: 7, time: 90.5, isPit: false },
    ];
    const deg = computeTyreDegradation(laps);
    expect(deg).not.toBeNull();
    expect(deg!).toBeCloseTo(0.1, 2);
  });

  it("projects pit-window rejoin positions, clean air, and undercut threats", () => {
    const drivers: F1Driver[] = [
      { driverNumber: 1, acronym: "VER", fullName: "Max Verstappen", broadcastName: "M VERSTAPPEN", teamName: "Red Bull", teamColour: "#3671C6", countryCode: "NED", headshotUrl: null },
      { driverNumber: 4, acronym: "NOR", fullName: "Lando Norris", broadcastName: "L NORRIS", teamName: "McLaren", teamColour: "#FF8000", countryCode: "GBR", headshotUrl: null },
      { driverNumber: 16, acronym: "LEC", fullName: "Charles Leclerc", broadcastName: "C LECLERC", teamName: "Ferrari", teamColour: "#E80020", countryCode: "MON", headshotUrl: null },
    ];

    // Lap 1..2: VER leads by 1.5s over NOR, LEC is 25s behind VER
    const laps: F1LapSummary[] = [
      { driverNumber: 1, lapNumber: 1, dateStart: null, lapDuration: 90.0, durationS1: 28, durationS2: 32, durationS3: 30, i1Speed: 310, i2Speed: 305, stSpeed: 322, isPitOutLap: false, segmentsS1: ["purple"], segmentsS2: ["green"], segmentsS3: ["green"] },
      { driverNumber: 4, lapNumber: 1, dateStart: null, lapDuration: 91.5, durationS1: 28.5, durationS2: 32.5, durationS3: 30.5, i1Speed: 308, i2Speed: 304, stSpeed: 320, isPitOutLap: false, segmentsS1: ["green"], segmentsS2: ["yellow"], segmentsS3: ["green"] },
      { driverNumber: 16, lapNumber: 1, dateStart: null, lapDuration: 115.0, durationS1: 35, durationS2: 40, durationS3: 40, i1Speed: 290, i2Speed: 290, stSpeed: 310, isPitOutLap: false, segmentsS1: ["yellow"], segmentsS2: ["yellow"], segmentsS3: ["yellow"] },
    ];

    const stints: F1Stint[] = [
      { driverNumber: 1, stintNumber: 1, compound: "MEDIUM", lapStart: 1, lapEnd: 20, tyreAgeAtStart: 0 },
      { driverNumber: 4, stintNumber: 1, compound: "MEDIUM", lapStart: 1, lapEnd: 20, tyreAgeAtStart: 0 },
      { driverNumber: 16, stintNumber: 1, compound: "HARD", lapStart: 1, lapEnd: 20, tyreAgeAtStart: 0 },
    ];

    const rows = buildTimingAndStrategy({
      drivers,
      laps,
      stints,
      pits: [],
      selectedLap: 1,
      pitLossNormalSec: 21.0,
      pitLossVscSec: 12.0,
    });

    expect(rows.map((r) => r.driver.acronym)).toEqual(["VER", "NOR", "LEC"]);
    // VER pitting with 21s loss -> targetGap 21.0s: behind NOR (1.5s) -> P2, ahead of LEC (25.0s) by 4.0s -> clean air!
    expect(rows[0].strategy.predictedRejoinPosNormal).toBe(2);
    expect(rows[0].strategy.cleanAirNormal).toBe(true);
    expect(rows[0].strategy.undercutThreatFrom).toContain("NOR");
    // NOR is 1.5s behind VER -> undercut target ahead is VER
    expect(rows[1].strategy.undercutTargetAhead).toBe("VER");
  });

  it("normalizes car_data onto distance axis and computes time delta", () => {
    const baseTime = Date.parse("2026-12-06T13:10:00.000Z");
    const fastSamples = Array.from({ length: 10 }, (_, i) => ({
      date: new Date(baseTime + i * 1000).toISOString(),
      speed: 252, // 70 m/s
      throttle: 100,
      brake: 0,
      n_gear: 7,
      rpm: 11200,
      drs: 12,
    }));
    const slowSamples = Array.from({ length: 10 }, (_, i) => ({
      date: new Date(baseTime + i * 1100).toISOString(),
      speed: 229, // slightly slower
      throttle: 90,
      brake: 0,
      n_gear: 6,
      rpm: 10500,
      drs: 0,
    }));

    const ptsA = normalizeTelemetryLap(fastSamples, 50);
    const ptsB = normalizeTelemetryLap(slowSamples, 50);
    expect(ptsA.length).toBe(10);
    expect(ptsA[ptsA.length - 1].distPct).toBeCloseTo(100, 1);

    const delta = computeDeltaSeries(ptsA, ptsB, 20);
    expect(delta).toHaveLength(21);
    // At lap end (100%), driver B took 9.9s vs driver A 9.0s -> positive delta ~0.9s (A faster)
    expect(delta[delta.length - 1].deltaSec).toBeCloseTo(0.9, 1);
  });
});
