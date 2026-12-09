import { describe, expect, it } from "vitest";
import type { OverallWcEntry, SkiJumpingStandingRow } from "../../shared/ski-jumping";
import {
  buildFourHillsKoBoard,
  computeCoachRequest,
  computeLiveWcProjection,
  computeWindFairnessAndMovers,
} from "../../web/features/ski-jumping/analytics";

function mockRow(partial: Partial<SkiJumpingStandingRow> & { bib: number; name: string }): SkiJumpingStandingRow {
  return {
    rank: 1,
    prevRank: 1,
    nation: "AUT",
    r1Dist: 130,
    r1Pts: 135,
    r1Rank: 1,
    r2Dist: 130,
    r2Pts: 135,
    speedKmh: 91.0,
    windMs: 0.2,
    windComp: -2.0,
    gate: 18,
    gateComp: 0,
    judgePts: 54.0,
    distPts: 78.0,
    totalPts: 270,
    diff: 0,
    ...partial,
  };
}

describe("Ski Jumping pro analytics (Coach Request, Live GWC, KO Board, Fairness)", () => {
  it("computes official 95% HS minimum distance and Coach Request gate bonus validity", () => {
    // Bergisel HS128 -> 95% = 121.6 -> rounded up to 0.5m = 122.0m
    const res = computeCoachRequest({
      hillSize: 128,
      baseToBeatM: 126.0,
      gateDelta: -2,
      windDeltaMs: 0,
    });
    expect(res.min95DistanceM).toBe(122.0);
    expect(res.gateBonusPts).toBe(9.0); // 2 * 4.5
    expect(res.adjustedToBeatM).toBe(121.0); // 126 - 9/1.8
    // 121.0m < 122.0m (95% HS) -> Coach bonus would NOT apply!
    expect(res.bonusValidAtToBeat).toBe(false);

    // Planica HS240 -> 95% = 228.0m, meterValue = 1.2
    const planica = computeCoachRequest({
      hillSize: 240,
      baseToBeatM: 236.0,
      gateDelta: -1,
      windDeltaMs: 0,
    });
    expect(planica.min95DistanceM).toBe(228.0);
    expect(planica.meterValue).toBe(1.2);
    expect(planica.bonusValidAtToBeat).toBe(true);
  });

  it("projects live Yellow Bib Overall World Cup standings with rank deltas", () => {
    const standings: OverallWcEntry[] = [
      { rank: 1, name: "Stephan Embacher", nation: "AUT", points: 300 },
      { rank: 2, name: "Jan Hoerl", nation: "AUT", points: 270 },
    ];
    const raceRows: SkiJumpingStandingRow[] = [
      mockRow({ bib: 1, rank: 1, name: "Jan Hoerl", totalPts: 295 }), // +100 -> 370
      mockRow({ bib: 2, rank: 4, name: "Stephan Embacher", totalPts: 280 }), // +50 -> 350
    ];

    const proj = computeLiveWcProjection(standings, raceRows, true);
    expect(proj[0].name).toBe("Jan Hoerl");
    expect(proj[0].projectedPoints).toBe(370);
    expect(proj[0].rankDelta).toBe(1); // 2 -> 1 (+1)
    expect(proj[1].name).toBe("Stephan Embacher");
    expect(proj[1].gapToYellow).toBe(20);
  });

  it("builds Four Hills KO duels and Top-5 Lucky Loser cut line", () => {
    const rows = Array.from({ length: 12 }, (_, i) =>
      mockRow({
        bib: i + 1,
        rank: i + 1,
        name: `Jumper ${i + 1}`,
        r1Pts: 140 - i * 3,
        totalPts: 140 - i * 3,
      }),
    );
    const ko = buildFourHillsKoBoard(rows, 137);
    expect(ko.duels).toHaveLength(6);
    expect(ko.duels[0].jumperA.bib).toBe(1);
    expect(ko.duels[0].jumperB.bib).toBe(12);
    expect(ko.duels[0].winnerBib).toBe(1);
    expect(ko.luckyLosers).toHaveLength(6);
    expect(ko.luckyLosers.filter((l) => l.isQualified)).toHaveLength(5);
  });

  it("identifies wind fairness extremes and biggest R1->R2 climber", () => {
    const rows = [
      mockRow({ bib: 1, rank: 1, r1Rank: 1, name: "Headwind Hero", windMs: 1.45, windComp: -15.6, speedKmh: 92.2, judgePts: 55.5, gate: 18 }),
      mockRow({ bib: 2, rank: 2, r1Rank: 9, name: "Big Climber", windMs: -0.65, windComp: 7.8, speedKmh: 91.5, judgePts: 53.0, gate: 19 }),
    ];
    const summary = computeWindFairnessAndMovers(rows);
    expect(summary.bestHeadwind?.name).toBe("Headwind Hero");
    expect(summary.worstTailwind?.name).toBe("Big Climber");
    expect(summary.biggestClimber?.row.name).toBe("Big Climber");
    expect(summary.biggestClimber?.gain).toBe(7);
    expect(summary.gatesUsed).toEqual([18, 19]);
  });
});
