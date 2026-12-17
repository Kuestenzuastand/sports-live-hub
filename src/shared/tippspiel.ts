import type { SportId } from "./sports";

export interface TippspielPick {
  eventId: string;
  sport: SportId;
  eventLabel: string;
  eventDate: string;
  lockUtc: string | null;
  playerName: string;
  p1: string;
  p2: string;
  p3: string;
  updatedAt: string;
}

export interface TippspielResult {
  eventId: string;
  sport: SportId;
  eventLabel: string;
  eventDate: string;
  p1: string;
  p2: string;
  p3: string;
  source: "auto" | "manual";
  updatedAt: string;
}

export interface TippspielPickScore {
  points: number;
  exactHits: number;
  podiumHits: number;
  perfectPodium: boolean;
  perSlot: [number, number, number];
}

export interface TippspielLeaderboardRow {
  rank: number;
  playerName: string;
  totalPoints: number;
  exactHits: number;
  podiumHits: number;
  perfectPodiums: number;
  scoredEvents: number;
  totalPicks: number;
}

export interface TippspielStatePayload {
  picks: TippspielPick[];
  results: TippspielResult[];
  leaderboard: TippspielLeaderboardRow[];
  updatedAt: string;
}

export function normalizeTipName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Punkte-Regeln fürs Freunde-Tippspiel:
 * - Exakter Platz (1./2./3.): +5 Punkte
 * - Richtiger Athlet/Fahrer auf dem Podest (anderer Platz): +2 Punkte
 * - Perfektes Podest (alle 3 exakt): +3 Bonus-Punkte (max. 18 Pkt pro Event)
 */
export function scoreTippspielPick(
  pick: Pick<TippspielPick, "p1" | "p2" | "p3">,
  result: Pick<TippspielResult, "p1" | "p2" | "p3">,
): TippspielPickScore {
  const actual = [
    normalizeTipName(result.p1),
    normalizeTipName(result.p2),
    normalizeTipName(result.p3),
  ];
  const actualSet = new Set(actual.filter(Boolean));
  const guesses = [
    normalizeTipName(pick.p1),
    normalizeTipName(pick.p2),
    normalizeTipName(pick.p3),
  ];

  const perSlot: [number, number, number] = [0, 0, 0];
  let exactHits = 0;
  let podiumHits = 0;
  const claimed = new Set<string>();

  // 1. Pass: Exakte Treffer zuerst vergeben, damit ein doppelt getippter Name nie doppelt zählt
  for (let i = 0; i < 3; i += 1) {
    const g = guesses[i];
    if (!g) continue;
    if (g === actual[i]) {
      perSlot[i] = 5;
      exactHits += 1;
      podiumHits += 1;
      claimed.add(g);
    }
  }

  // 2. Pass: Podest-Treffer auf falscher Position (nur für noch nicht gewertete Namen)
  for (let i = 0; i < 3; i += 1) {
    if (perSlot[i] > 0) continue;
    const g = guesses[i];
    if (!g) continue;
    if (actualSet.has(g) && !claimed.has(g)) {
      perSlot[i] = 2;
      podiumHits += 1;
      claimed.add(g);
    }
  }

  const perfectPodium = exactHits === 3;
  const points = perSlot[0] + perSlot[1] + perSlot[2] + (perfectPodium ? 3 : 0);
  return {
    points,
    exactHits,
    podiumHits,
    perfectPodium,
    perSlot,
  };
}

export function computeTippspielLeaderboard(
  picks: TippspielPick[],
  results: TippspielResult[],
  sportFilter?: SportId | "all",
): TippspielLeaderboardRow[] {
  const resultMap = new Map<string, TippspielResult>();
  for (const r of results) {
    if (sportFilter && sportFilter !== "all" && r.sport !== sportFilter) continue;
    resultMap.set(r.eventId, r);
  }

  const players = new Map<
    string,
    {
      playerName: string;
      totalPoints: number;
      exactHits: number;
      podiumHits: number;
      perfectPodiums: number;
      scoredEvents: number;
      totalPicks: number;
    }
  >();

  for (const p of picks) {
    if (sportFilter && sportFilter !== "all" && p.sport !== sportFilter) continue;
    const key = normalizeTipName(p.playerName);
    if (!key) continue;
    const row = players.get(key) ?? {
      playerName: p.playerName.trim(),
      totalPoints: 0,
      exactHits: 0,
      podiumHits: 0,
      perfectPodiums: 0,
      scoredEvents: 0,
      totalPicks: 0,
    };
    row.totalPicks += 1;
    const res = resultMap.get(p.eventId);
    if (res) {
      const sc = scoreTippspielPick(p, res);
      row.totalPoints += sc.points;
      row.exactHits += sc.exactHits;
      row.podiumHits += sc.podiumHits;
      if (sc.perfectPodium) row.perfectPodiums += 1;
      row.scoredEvents += 1;
    }
    players.set(key, row);
  }

  const sorted = [...players.values()].sort(
    (a, b) =>
      b.totalPoints - a.totalPoints ||
      b.exactHits - a.exactHits ||
      b.perfectPodiums - a.perfectPodiums ||
      a.playerName.localeCompare(b.playerName),
  );

  return sorted.map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }));
}
