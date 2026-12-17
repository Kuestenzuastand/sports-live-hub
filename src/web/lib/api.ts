import type {
  AthleteCareerProfile,
  ChampionshipMedalsPayload,
  SkiCupStandingsSeasonPayload,
  SkiJumpingEventsPayload,
  SkiJumpingLivePayload,
  SkiNewsItem,
} from "../../shared/ski-jumping";
import type {
  TippspielPick,
  TippspielResult,
  TippspielStatePayload,
} from "../../shared/tippspiel";
import type {
  F1SessionOverviewPayload,
  F1SessionSummary,
  F1TeamRadioPayload,
  F1TelemetryComparePayload,
  F1TrackMapPayload,
} from "../../shared/formula1";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(path, init);
  const data = (await resp.json()) as T & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || `HTTP ${resp.status}`);
  }
  return data;
}

export function getSkiJumpingEvents(): Promise<SkiJumpingEventsPayload> {
  return apiFetch<SkiJumpingEventsPayload>("/api/v1/ski-jumping/events");
}

export function getSkiJumpingLive(
  codex: string,
  round?: string | null,
): Promise<SkiJumpingLivePayload> {
  const q = round ? `?round=${encodeURIComponent(round)}` : "";
  return apiFetch<SkiJumpingLivePayload>(`/api/v1/ski-jumping/live/${encodeURIComponent(codex)}${q}`);
}

export function getSkiJumpingStandings(
  season?: number,
): Promise<SkiCupStandingsSeasonPayload> {
  const q = season ? `?season=${season}` : "";
  return apiFetch<SkiCupStandingsSeasonPayload>(`/api/v1/ski-jumping/standings${q}`);
}

export function getSkiJumpingAthleteCareer(competitorId: string): Promise<AthleteCareerProfile> {
  return apiFetch<AthleteCareerProfile>(
    `/api/v1/ski-jumping/athlete/${encodeURIComponent(competitorId)}`,
  );
}

export function getSkiJumpingNews(): Promise<{ items: SkiNewsItem[]; fetchedAt: string }> {
  return apiFetch<{ items: SkiNewsItem[]; fetchedAt: string }>("/api/v1/ski-jumping/news");
}

export function getChampionshipMedals(): Promise<ChampionshipMedalsPayload> {
  return apiFetch<ChampionshipMedalsPayload>("/api/v1/ski-jumping/medals");
}

export function getTippspielState(): Promise<TippspielStatePayload> {
  return apiFetch<TippspielStatePayload>("/api/v1/tippspiel/state");
}

export function submitTippspielPick(
  pick: Omit<TippspielPick, "updatedAt">,
): Promise<TippspielStatePayload> {
  return apiFetch<TippspielStatePayload>("/api/v1/tippspiel/pick", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(pick),
  });
}

export function deleteTippspielPick(
  eventId: string,
  playerName: string,
): Promise<TippspielStatePayload> {
  return apiFetch<TippspielStatePayload>("/api/v1/tippspiel/pick", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eventId, playerName }),
  });
}

export function submitTippspielResult(
  result: Omit<TippspielResult, "updatedAt">,
): Promise<TippspielStatePayload> {
  return apiFetch<TippspielStatePayload>("/api/v1/tippspiel/result", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(result),
  });
}

export function getF1Sessions(year: number): Promise<{ year: number; sessions: F1SessionSummary[] }> {
  return apiFetch<{ year: number; sessions: F1SessionSummary[] }>(`/api/v1/f1/sessions?year=${year}`);
}

export function getF1SessionOverview(
  sessionKey: number,
  lap?: number | null,
): Promise<F1SessionOverviewPayload> {
  const q = lap ? `?lap=${lap}` : "";
  return apiFetch<F1SessionOverviewPayload>(`/api/v1/f1/session/${sessionKey}/overview${q}`);
}

export function getF1TelemetryCompare(params: {
  sessionKey: number;
  driverA: number;
  driverB: number;
  lapA: number;
  lapB: number;
}): Promise<F1TelemetryComparePayload> {
  const qs = new URLSearchParams({
    driverA: String(params.driverA),
    driverB: String(params.driverB),
    lapA: String(params.lapA),
    lapB: String(params.lapB),
  });
  return apiFetch<F1TelemetryComparePayload>(
    `/api/v1/f1/session/${params.sessionKey}/telemetry?${qs.toString()}`,
  );
}

export function getF1TrackMap(
  sessionKey: number,
  lap: number,
): Promise<F1TrackMapPayload> {
  return apiFetch<F1TrackMapPayload>(
    `/api/v1/f1/session/${sessionKey}/trackmap?lap=${lap}`,
  );
}

export function getF1TeamRadio(sessionKey: number): Promise<F1TeamRadioPayload> {
  return apiFetch<F1TeamRadioPayload>(`/api/v1/f1/session/${sessionKey}/radio`);
}
