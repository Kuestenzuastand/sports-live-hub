import { describe, expect, it } from "vitest";
import { selectDelayedSnapshot } from "../../shared/delay-buffer";
import {
  computeDrsStatusMap,
  computeGapEvolution,
  computePitExitGhostOnTrack,
  isQualifyingSession,
} from "../../web/features/formula1/f1SecondScreenAnalytics";
import {
  computeFavoriteQueue,
  computeInrunWindTrend,
  computeNationsTeamStandings,
  computeTop30FinalCut,
} from "../../web/features/ski-jumping/analytics";
import type { F1TimingRow } from "../../shared/formula1";
import type { SkiJumpingLivePayload, SkiJumpingStandingRow } from "../../shared/ski-jumping";

describe("Second-Screen TV-Delay Spoiler-Schutz", () => {
  it("hält neuere Snapshots zurück bis delaySec abgelaufen ist", () => {
    const t0 = 1_700_000_000_000;
    const buf = [
      { receivedAt: t0, data: { lap: 10 } },
      { receivedAt: t0 + 15_000, data: { lap: 11 } },
      { receivedAt: t0 + 30_000, data: { lap: 12 } },
    ];

    // 0s Delay -> sofort neuester Stand
    expect(selectDelayedSnapshot(buf, t0 + 32_000, 0).data?.lap).toBe(12);

    // 30s Delay bei t0+32s -> zeigt lap 10 (nicht 11 oder 12!)
    const delayed = selectDelayedSnapshot(buf, t0 + 32_000, 30);
    expect(delayed.ready).toBe(true);
    expect(delayed.data?.lap).toBe(10);
    expect(delayed.pendingCount).toBe(2);

    // 30s Delay bei t0+46s -> lap 11 ist jetzt alt genug (>= 30s)
    const next = selectDelayedSnapshot(buf, t0 + 46_000, 30);
    expect(next.data?.lap).toBe(11);
    expect(next.pendingCount).toBe(1);
  });
});

describe("Formel 1 Second-Screen Analytics (Gap, DRS-Zug, Pit-Exit-Ghost, Quali)", () => {
  it("berechnet Gap-Evolution & Aufhol-Rate zwischen zwei Fahrern", () => {
    const lapTimes = {
      1: [
        { lap: 1, time: 90.0, compound: "MEDIUM" as const, isPit: false },
        { lap: 2, time: 90.5, compound: "MEDIUM" as const, isPit: false },
        { lap: 3, time: 90.5, compound: "MEDIUM" as const, isPit: false },
        { lap: 4, time: 90.5, compound: "MEDIUM" as const, isPit: false },
      ],
      4: [
        { lap: 1, time: 92.0, compound: "HARD" as const, isPit: false },
        { lap: 2, time: 90.0, compound: "HARD" as const, isPit: false },
        { lap: 3, time: 90.0, compound: "HARD" as const, isPit: false },
        { lap: 4, time: 90.0, compound: "HARD" as const, isPit: false },
      ],
    };

    const res = computeGapEvolution(lapTimes, 1, 4, 4);
    expect(res.points).toHaveLength(4);
    // Runde 1: A +2.0s vor B; danach holt B jede Runde 0.5s auf -> R4 = +0.5s (im DRS!)
    expect(res.latestGapSec).toBe(0.5);
    expect(res.inDrsRange).toBe(true);
    expect(res.closingRatePerLap).toBeLessThan(0);
  });

  it("erkennt DRS-Fenster (<= 1.0s) und DRS-Züge (3+ Autos)", () => {
    const makeRow = (pos: number, num: number, acr: string, intervalSec: number | null): F1TimingRow => ({
      position: pos,
      driver: {
        driverNumber: num,
        acronym: acr,
        fullName: acr,
        broadcastName: acr,
        teamName: "Team",
        teamColour: "#fff",
        countryCode: "GBR",
        headshotUrl: null,
      },
      lapNumber: 20,
      gapToLeaderSec: pos === 1 ? 0 : pos,
      gapToLeaderText: pos === 1 ? "LEADER" : `+${pos}.0`,
      intervalSec,
      intervalText: intervalSec !== null ? `+${intervalSec}` : "—",
      lastLapDuration: 90,
      bestLapDuration: 89,
      s1: 30,
      s2: 30,
      s3: 30,
      speedTrap: 320,
      segmentsS1: [],
      segmentsS2: [],
      segmentsS3: [],
      inPit: false,
      stints: [],
      pitCount: 0,
      strategy: {
        currentCompound: "MEDIUM",
        tyreAgeLaps: 10,
        stintCount: 1,
        degSecPerLap: 0.05,
        predictedRejoinPosNormal: pos + 3,
        predictedRejoinPosVsc: pos + 1,
        rejoinGapAheadNormal: 2,
        rejoinGapBehindNormal: 2,
        cleanAirNormal: true,
        cleanAirVsc: true,
        undercutThreatFrom: [],
        undercutTargetAhead: null,
      },
    });

    const rows = [
      makeRow(1, 1, "VER", null),
      makeRow(2, 4, "NOR", 0.7),
      makeRow(3, 16, "LEC", 0.6),
      makeRow(4, 44, "HAM", 2.4),
    ];
    const map = computeDrsStatusMap(rows);
    expect(map.get(4)?.inDrs).toBe(true);
    expect(map.get(4)?.trainLength).toBe(3);
    expect(map.get(16)?.trainLeaderAcronym).toBe("VER");
    expect(map.get(44)?.inDrs).toBe(false);
    expect(isQualifyingSession("Qualifying", "Qualifying")).toBe(true);
    expect(isQualifyingSession("Race", "Race")).toBe(false);
  });

  it("projiziert Pit-Exit-Ghost rückwärts entlang der geschlossenen Streckenkontur", () => {
    // Quadratische Teststrecke (Umfang 400px)
    const outline = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
      { x: 0, y: 50 },
      { x: 0, y: 25 },
    ];
    // 25% Rundenverlust bei Auto an (100,0) -> springt zurück Richtung (0,0)
    const ghost = computePitExitGhostOnTrack(outline, { x: 100, y: 0 }, 80, 20);
    expect(ghost).not.toBeNull();
    expect(ghost!.x).toBeLessThan(100);
  });
});

describe("Skispringen Second-Screen Analytics (Top-30 Cut, Trend, Nationen, Queue)", () => {
  const makeSjRow = (
    rank: number,
    bib: number,
    name: string,
    nation: string,
    pts: number,
    speed: number,
    wind: number,
  ): SkiJumpingStandingRow => ({
    rank,
    prevRank: null,
    bib,
    name,
    nation,
    r1Dist: 130,
    r1Pts: pts,
    r1Rank: rank,
    r2Dist: null,
    r2Pts: null,
    speedKmh: speed,
    windMs: wind,
    windComp: -wind * 10,
    gate: 16,
    gateComp: 0,
    judgePts: 54,
    distPts: 78,
    totalPts: pts,
    diff: null,
  });

  it("erkennt Top-30 Final-Cut-Linie & mathematisch sichere Q-Qualifikanten", () => {
    const rows: SkiJumpingStandingRow[] = [];
    for (let i = 1; i <= 35; i++) {
      rows.push(makeSjRow(i, i, `Jumper ${i}`, i % 2 === 0 ? "AUT" : "GER", 150 - i, 91.5, 0.2));
    }
    // 50 Starter gesamt, 35 gesprungen -> 15 übrig -> Rang 1..15 sind sicher in Top 30 (15+15 <= 30)
    const cut = computeTop30FinalCut(rows, 50, true);
    expect(cut.active).toBe(true);
    expect(cut.remainingToJump).toBe(15);
    expect(cut.lockedBibs.has(15)).toBe(true);
    expect(cut.lockedBibs.has(16)).toBe(false);
    expect(cut.cutPoints).toBe(120);
  });

  it("erkennt langsamer werdende Anlaufspur, Nationen-Top4 & Favoriten-Queue", () => {
    const rows = [
      makeSjRow(1, 1, "Stefan Kraft", "AUT", 140, 92.4, 0.1),
      makeSjRow(2, 2, "Jan Hoerl", "AUT", 138, 92.2, 0.1),
      makeSjRow(3, 3, "Daniel Tschofenig", "AUT", 136, 92.0, 0.2),
      makeSjRow(4, 4, "Andreas Wellinger", "GER", 135, 91.4, 0.4),
      makeSjRow(5, 5, "Pius Paschke", "GER", 133, 91.2, 0.5),
      makeSjRow(6, 6, "Karl Geiger", "GER", 131, 91.0, 0.6),
    ];

    const trend = computeInrunWindTrend(rows);
    expect(trend.speedDeltaKmh).toBeLessThan(-0.5);
    expect(trend.speedSummary).toContain("langsamer");
    expect(trend.windDeltaMs).toBeGreaterThan(0.2);

    const nations = computeNationsTeamStandings(rows, 140);
    expect(nations[0].nation).toBe("AUT");
    expect(nations[0].top4Points).toBeCloseTo(414.0, 1);

    const mockPayload = {
      codex: "0010",
      isLiveActive: true,
      liveVersion: 12,
      eventTitle: "Test",
      eventPlace: "Titisee",
      roundHeader: "First Round",
      hillSize: 142,
      kPoint: 125,
      tickerMessages: [],
      windAverageMs: 0.2,
      windCorridorMinMs: -1.5,
      windCorridorMaxMs: 2.0,
      currentJumper: {
        bib: 10,
        name: "Stefan Kraft",
        nation: "AUT",
        currentRank: null,
        statusText: "",
        light: "green" as const,
        gate: 16,
        windMs: 0.2,
        windComp: -2,
        speedKmh: 91,
        toBeatMeters: 132,
        lastDistM: null,
      },
      nextJumpers: [
        { bib: 11, name: "Other Jumper", nation: "NOR", currentRank: null, r1Points: null },
        { bib: 12, name: "Andreas Wellinger", nation: "GER", currentRank: null, r1Points: null },
      ],
      windSensors: [],
      windHistory: [],
      standings: rows,
      fetchedAt: new Date().toISOString(),
    } satisfies SkiJumpingLivePayload;

    const queue = computeFavoriteQueue(
      mockPayload,
      (name) => name.includes("Kraft") || name.includes("Wellinger"),
    );
    expect(queue).toHaveLength(2);
    expect(queue[0].jumpersAhead).toBe(0); // Kraft am Balken
    expect(queue[1].jumpersAhead).toBe(2); // Wellinger in 2 Springern
  });
});
