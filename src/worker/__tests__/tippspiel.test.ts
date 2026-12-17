import { describe, expect, it } from "vitest";
import {
  computeTippspielLeaderboard,
  normalizeTipName,
  scoreTippspielPick,
  type TippspielPick,
  type TippspielResult,
} from "../../shared/tippspiel";

describe("Tippspiel scoring and leaderboard", () => {
  const result: TippspielResult = {
    eventId: "sj:2026-12-19:0031",
    sport: "ski-jumping",
    eventLabel: "Engelberg · Einzel (Herren)",
    eventDate: "2026-12-19",
    p1: "Daniel Tschofenig",
    p2: "Jan Hörl",
    p3: "Stefan Kraft",
    source: "auto",
    updatedAt: "2026-12-19T17:30:00Z",
  };

  it("normalizes diacritics and whitespace consistently", () => {
    expect(normalizeTipName("  Jan   Hörl ")).toBe("jan horl");
    expect(normalizeTipName("KOBAYASHI  Ryoyu")).toBe("kobayashi ryoyu");
  });

  it("awards 18 points for a perfect podium (3x5 + 3 bonus)", () => {
    const pick: TippspielPick = {
      eventId: result.eventId,
      sport: "ski-jumping",
      eventLabel: result.eventLabel,
      eventDate: "2026-12-19",
      lockUtc: "2026-12-19T15:00:00Z",
      playerName: "Johannes",
      p1: "Daniel Tschofenig",
      p2: "Jan Horl",
      p3: "Stefan Kraft",
      updatedAt: "2026-12-19T14:00:00Z",
    };
    const score = scoreTippspielPick(pick, result);
    expect(score).toEqual({
      points: 18,
      exactHits: 3,
      podiumHits: 3,
      perfectPodium: true,
      perSlot: [5, 5, 5],
    });
  });

  it("awards +5 exact, +2 podium wrong slot, and prevents duplicate-guess farming", () => {
    const pick: TippspielPick = {
      eventId: result.eventId,
      sport: "ski-jumping",
      eventLabel: result.eventLabel,
      eventDate: "2026-12-19",
      lockUtc: "2026-12-19T15:00:00Z",
      playerName: "Alex",
      p1: "Daniel Tschofenig", // exact (+5)
      p2: "Stefan Kraft", // duplicate of exact slot 3 -> +0!
      p3: "Stefan Kraft", // exact (+5)
      updatedAt: "2026-12-19T14:00:00Z",
    };
    const score = scoreTippspielPick(pick, result);
    expect(score).toEqual({
      points: 10,
      exactHits: 2,
      podiumHits: 2,
      perfectPodium: false,
      perSlot: [5, 0, 5],
    });

    const dupWrongPos = scoreTippspielPick(
      { p1: "Daniel Tschofenig", p2: "Stefan Kraft", p3: "Jan Hörl" },
      result,
    );
    expect(dupWrongPos).toEqual({
      points: 9,
      exactHits: 1,
      podiumHits: 3,
      perfectPodium: false,
      perSlot: [5, 2, 2],
    });
  });

  it("computes multi-sport leaderboard and supports sport filtering", () => {
    const f1Result: TippspielResult = {
      eventId: "f1:2026-monza",
      sport: "formula1",
      eventLabel: "Monza GP",
      eventDate: "2026-09-06",
      p1: "Max Verstappen",
      p2: "Lando Norris",
      p3: "Charles Leclerc",
      source: "manual",
      updatedAt: "2026-09-06T16:00:00Z",
    };
    const picks: TippspielPick[] = [
      {
        eventId: result.eventId,
        sport: "ski-jumping",
        eventLabel: result.eventLabel,
        eventDate: "2026-12-19",
        lockUtc: "2026-12-19T15:00:00Z",
        playerName: "Johannes",
        p1: "Daniel Tschofenig",
        p2: "Jan Hörl",
        p3: "Stefan Kraft",
        updatedAt: "2026-12-19T14:00:00Z",
      },
      {
        eventId: result.eventId,
        sport: "ski-jumping",
        eventLabel: result.eventLabel,
        eventDate: "2026-12-19",
        lockUtc: "2026-12-19T15:00:00Z",
        playerName: "Lukas",
        p1: "Stefan Kraft",
        p2: "Daniel Tschofenig",
        p3: "Pius Paschke",
        updatedAt: "2026-12-19T14:05:00Z",
      },
      {
        eventId: f1Result.eventId,
        sport: "formula1",
        eventLabel: f1Result.eventLabel,
        eventDate: "2026-09-06",
        lockUtc: "2026-09-06T13:00:00Z",
        playerName: "Lukas",
        p1: "Max Verstappen",
        p2: "Lando Norris",
        p3: "Charles Leclerc",
        updatedAt: "2026-09-06T12:00:00Z",
      },
    ];

    const overall = computeTippspielLeaderboard(picks, [result, f1Result], "all");
    expect(overall[0]).toMatchObject({ playerName: "Lukas", totalPoints: 22, perfectPodiums: 1, scoredEvents: 2 });
    expect(overall[1]).toMatchObject({ playerName: "Johannes", totalPoints: 18, perfectPodiums: 1, scoredEvents: 1 });

    const skiOnly = computeTippspielLeaderboard(picks, [result, f1Result], "ski-jumping");
    expect(skiOnly[0]).toMatchObject({ playerName: "Johannes", totalPoints: 18 });
    expect(skiOnly[1]).toMatchObject({ playerName: "Lukas", totalPoints: 4 });
  });
});
