import {
  buildAuthCookieHeader,
  buildClearAuthCookieHeader,
  createSessionToken,
  extractCookieValue,
  isLocalDevHost,
  renderPrivateLoginPage,
  verifyPasswordConstantTime,
  verifySessionToken,
} from "./auth";
import {
  fetchChampionshipMedals,
  fetchFisAthleteCareer,
  fetchSeasonCupStandings,
  fetchSkiJumpingEvents,
  fetchSkiJumpingLive,
  fetchSkiJumpingNews,
} from "./sports/ski-jumping";
export { TippspielRoom } from "./tippspiel-do";
import {
  fetchF1SessionOverview,
  fetchF1Sessions,
  fetchF1TeamRadio,
  fetchF1TelemetryCompare,
  fetchF1TrackMap,
} from "./sports/formula1";

export interface Env {
  ASSETS?: Fetcher;
  TIPPSPIEL_DO?: DurableObjectNamespace;
  ACCESS_PASSWORD?: string;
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
      "Cache-Control": maxAgeSec > 0 ? `private, max-age=${maxAgeSec}` : "no-store, private",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

function withNoIndex(resp: Response): Response {
  const headers = new Headers(resp.headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;
    const isHttps = url.protocol === "https:";
    const isLocal = isLocalDevHost(url.hostname);

    // Suchmaschinen generell aussperren (auch vor dem Login sichtbar)
    if (pathname === "/robots.txt") {
      return new Response("User-agent: *\nDisallow: /\n", {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
        },
      });
    }

    // --- PRIVATER PASSWORT-ZUGANG (Freunde & Bekannte) ---
    const accessPassword = env.ACCESS_PASSWORD?.trim() ?? "";

    if (pathname === "/_auth/logout") {
      return new Response(null, {
        status: 303,
        headers: {
          Location: "/",
          "Set-Cookie": buildClearAuthCookieHeader(isHttps),
          "Cache-Control": "no-store",
        },
      });
    }

    if (pathname === "/_auth/login" && request.method === "POST") {
      if (!accessPassword) {
        return renderPrivateLoginPage({ misconfigured: true });
      }
      let submitted = "";
      const contentType = request.headers.get("Content-Type") ?? "";
      if (contentType.includes("application/json")) {
        const body = (await request.json().catch(() => ({}))) as { password?: string };
        submitted = String(body.password ?? "");
      } else {
        const form = await request.formData().catch(() => null);
        submitted = String(form?.get("password") ?? "");
      }

      const ok = await verifyPasswordConstantTime(submitted, accessPassword);
      if (!ok) {
        if (contentType.includes("application/json")) {
          return jsonResponse({ error: "Falsches Passwort" }, 401, 0);
        }
        return renderPrivateLoginPage({
          errorMessage: "Falsches Passwort – bitte erneut versuchen.",
        });
      }

      const token = await createSessionToken(accessPassword);
      const cookieHeader = buildAuthCookieHeader(token, isHttps);
      if (contentType.includes("application/json")) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Set-Cookie": cookieHeader,
            "Cache-Control": "no-store",
            "X-Robots-Tag": "noindex, nofollow",
          },
        });
      }
      return new Response(null, {
        status: 303,
        headers: {
          Location: "/",
          "Set-Cookie": cookieHeader,
          "Cache-Control": "no-store",
        },
      });
    }

    // Schutz greift auf Produktion IMMER (Fail-Closed, falls ACCESS_PASSWORD noch nicht gesetzt);
    // nur auf lokalem dev-Server ohne gesetztes ACCESS_PASSWORD offen.
    if (accessPassword || !isLocal) {
      if (!accessPassword) {
        if (pathname.startsWith("/api/")) {
          return jsonResponse({ error: "Privater Zugang noch nicht konfiguriert" }, 503, 0);
        }
        return renderPrivateLoginPage({ misconfigured: true });
      }

      const token = extractCookieValue(request.headers.get("Cookie"));
      const isAuthed = await verifySessionToken(token, accessPassword);
      if (!isAuthed) {
        if (pathname.startsWith("/api/")) {
          return jsonResponse({ error: "Nicht angemeldet" }, 401, 0);
        }
        return renderPrivateLoginPage({});
      }
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    }

    // Eingeloggt & kein API-Pfad → statische Frontend-Assets ausliefern
    if (!pathname.startsWith("/api/")) {
      if (env.ASSETS) {
        const assetResp = await env.ASSETS.fetch(request);
        return withNoIndex(assetResp);
      }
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

      if (pathname === "/api/v1/ski-jumping/standings") {
        const seasonParam = searchParams.get("season");
        const seasonRaw = seasonParam ? Number(seasonParam) : undefined;
        const payload = await fetchSeasonCupStandings(
          seasonRaw,
          env.SKI_CALENDAR_STATUS_URL || DEFAULT_CALENDAR_STATUS_URL,
        );
        return jsonResponse(payload, 200, 600);
      }

      const sjAthleteMatch = pathname.match(/^\/api\/v1\/ski-jumping\/athlete\/(\d{1,10})$/);
      if (sjAthleteMatch) {
        const profile = await fetchFisAthleteCareer(
          sjAthleteMatch[1],
          env.SKI_CALENDAR_STATUS_URL || DEFAULT_CALENDAR_STATUS_URL,
        );
        return jsonResponse(profile, 200, 900);
      }

      const sjMatch = pathname.match(/^\/api\/v1\/ski-jumping\/live\/(\d{1,5})$/);
      if (sjMatch) {
        const roundParam = searchParams.get("round");
        const payload = await fetchSkiJumpingLive(sjMatch[1], roundParam);
        return jsonResponse(payload, 200, payload.isLiveActive && !roundParam ? 2 : 30);
      }

      if (pathname === "/api/v1/ski-jumping/news") {
        const items = await fetchSkiJumpingNews();
        return jsonResponse({ items, fetchedAt: new Date().toISOString() }, 200, 600);
      }

      if (pathname === "/api/v1/ski-jumping/medals") {
        const payload = await fetchChampionshipMedals(
          env.SKI_CALENDAR_STATUS_URL || DEFAULT_CALENDAR_STATUS_URL,
        );
        return jsonResponse(payload, 200, 900);
      }

      // --- FREUNDE-TIPPSPIEL (SQLite Durable Object) ---
      if (pathname.startsWith("/api/v1/tippspiel/")) {
        if (!env.TIPPSPIEL_DO) {
          return jsonResponse({ error: "Tippspiel-Speicher nicht gebunden" }, 503, 0);
        }
        const subPath = pathname.replace(/^\/api\/v1\/tippspiel/, "") || "/state";
        const stub = env.TIPPSPIEL_DO.get(env.TIPPSPIEL_DO.idFromName("friends-main"));
        const doResp = await stub.fetch(
          new Request(`https://tippspiel.internal${subPath}`, {
            method: request.method,
            headers: request.headers,
            body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
          }),
        );
        return withNoIndex(doResp);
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
