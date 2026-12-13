import { fetchSkiJumpingEvents, fetchSkiJumpingLive } from "./sports/ski-jumping";
import {
  fetchF1SessionOverview,
  fetchF1Sessions,
  fetchF1TeamRadio,
  fetchF1TelemetryCompare,
  fetchF1TrackMap,
} from "./sports/formula1";

export interface Env {
  SKI_CALENDAR_STATUS_URL?: string;
  OPENF1_USERNAME?: string;
  OPENF1_PASSWORD?: string;
}

const DEFAULT_CALENDAR_STATUS_URL =
  "https://kuestenzuastand.github.io/fis-skispringen-kalender/status.json";

function jsonResponse(data: unknown, status = 200, maxAgeSec = 5): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${maxAgeSec}`,
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    if (!pathname.startsWith("/api/")) {
      return new Response("Not Found", { status: 404 });
    }

    const startedAt = Date.now();
    try {
      // Healthcheck
      if (pathname === "/api/v1/health") {
        return jsonResponse({
          status: "ok",
          sports: ["ski-jumping", "formula1"],
          openf1LiveAuth: Boolean(env.OPENF1_USERNAME && env.OPENF1_PASSWORD),
          timestamp: new Date().toISOString(),
        }, 200, 10);
      }

      // --- SKISPRINGEN ---
      if (pathname === "/api/v1/ski-jumping/events") {
        const payload = await fetchSkiJumpingEvents(
          env.SKI_CALENDAR_STATUS_URL || DEFAULT_CALENDAR_STATUS_URL,
        );
        return jsonResponse(payload, 200, 15);
      }

      const sjMatch = pathname.match(/^\/api\/v1\/ski-jumping\/live\/(\d{1,5})$/);
      if (sjMatch) {
        const payload = await fetchSkiJumpingLive(sjMatch[1]);
        return jsonResponse(payload, 200, payload.isLiveActive ? 2 : 30);
      }

      // --- FORMEL 1 ---
      const f1Auth =
        env.OPENF1_USERNAME && env.OPENF1_PASSWORD
          ? { username: env.OPENF1_USERNAME, password: env.OPENF1_PASSWORD }
          : undefined;

      if (pathname === "/api/v1/f1/sessions") {
        const year = Number(searchParams.get("year") ?? String(new Date().getUTCFullYear()));
        const safeYear = Number.isFinite(year) && year >= 2023 && year <= 2030 ? year : new Date().getUTCFullYear();
        const sessions = await fetchF1Sessions(safeYear, f1Auth);
        const isCurrentYear = safeYear === new Date().getUTCFullYear();
        return jsonResponse({ year: safeYear, sessions }, 200, isCurrentYear ? 30 : 300);
      }

      const f1OverviewMatch = pathname.match(/^\/api\/v1\/f1\/session\/(\d+)\/overview$/);
      if (f1OverviewMatch) {
        const sessionKey = Number(f1OverviewMatch[1]);
        const lapParam = searchParams.get("lap");
        const requestedLap = lapParam ? Number(lapParam) : null;
        const payload = await fetchF1SessionOverview(
          sessionKey,
          requestedLap && Number.isFinite(requestedLap) ? requestedLap : null,
          f1Auth,
        );
        return jsonResponse(payload, 200, 15);
      }

      const f1TelMatch = pathname.match(/^\/api\/v1\/f1\/session\/(\d+)\/telemetry$/);
      if (f1TelMatch) {
        const sessionKey = Number(f1TelMatch[1]);
        const driverA = Number(searchParams.get("driverA") ?? "1");
        const driverB = Number(searchParams.get("driverB") ?? "4");
        const lapA = Number(searchParams.get("lapA") ?? "10");
        const lapB = Number(searchParams.get("lapB") ?? String(lapA));
        const payload = await fetchF1TelemetryCompare({
          sessionKey,
          driverANum: driverA,
          driverBNum: driverB,
          lapANum: lapA,
          lapBNum: lapB,
          auth: f1Auth,
        });
        return jsonResponse(payload, 200, 600);
      }

      const f1TrackMatch = pathname.match(/^\/api\/v1\/f1\/session\/(\d+)\/trackmap$/);
      if (f1TrackMatch) {
        const sessionKey = Number(f1TrackMatch[1]);
        const lap = Number(searchParams.get("lap") ?? "10");
        const payload = await fetchF1TrackMap({
          sessionKey,
          lapNumber: Number.isFinite(lap) && lap >= 1 ? lap : 10,
          auth: f1Auth,
        });
        return jsonResponse(payload, 200, 300);
      }

      const f1RadioMatch = pathname.match(/^\/api\/v1\/f1\/session\/(\d+)\/radio$/);
      if (f1RadioMatch) {
        const sessionKey = Number(f1RadioMatch[1]);
        const payload = await fetchF1TeamRadio(sessionKey, f1Auth);
        return jsonResponse(payload, 200, 120);
      }

      return jsonResponse({ error: "Unbekannter API-Endpunkt", path: pathname }, 404, 0);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(
        JSON.stringify({
          level: "error",
          path: pathname,
          durationMs: Date.now() - startedAt,
          error: message,
        }),
      );
      return jsonResponse({ error: message }, 502, 0);
    }
  },
};
