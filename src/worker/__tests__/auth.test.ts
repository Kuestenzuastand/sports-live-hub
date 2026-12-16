import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  extractCookieValue,
  verifyPasswordConstantTime,
  verifySessionToken,
} from "../auth";
import worker from "../index";

describe("Private Password Gate (Freunde & Bekannte)", () => {
  it("verifies passwords in constant time and signs/validates HMAC session tokens", async () => {
    expect(await verifyPasswordConstantTime("geheim123", "geheim123")).toBe(true);
    expect(await verifyPasswordConstantTime("falsch", "geheim123")).toBe(false);
    expect(await verifyPasswordConstantTime("", "geheim123")).toBe(false);

    const nowSec = 1_765_000_000;
    const token = await createSessionToken("geheim123", nowSec);
    expect(await verifySessionToken(token, "geheim123", nowSec + 60)).toBe(true);
    // Manipulierter Token oder geändertes Passwort wird abgewiesen
    expect(await verifySessionToken(`${token}00`, "geheim123", nowSec + 60)).toBe(false);
    expect(await verifySessionToken(token, "neuesPasswort", nowSec + 60)).toBe(false);
    // Abgelaufen (> 90 Tage)
    expect(await verifySessionToken(token, "geheim123", nowSec + 91 * 86400)).toBe(false);
  });

  it("blocks unauthenticated HTML & API requests, allows robots.txt, and unlocks after login", async () => {
    const env = { ACCESS_PASSWORD: "freunde-passwort" };

    // robots.txt sperrt Suchmaschinen aus
    const robots = await worker.fetch(new Request("https://sports-live-hub.kuestenzuastand.workers.dev/robots.txt"), env);
    expect(robots.status).toBe(200);
    expect(await robots.text()).toContain("Disallow: /");

    // Unangemeldet: Hauptseite liefert Login-Maske (401 + noindex), keine App-Daten
    const unauthPage = await worker.fetch(new Request("https://sports-live-hub.kuestenzuastand.workers.dev/"), env);
    expect(unauthPage.status).toBe(401);
    expect(unauthPage.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(await unauthPage.text()).toContain("Privater Kreis");

    // Unangemeldet: API liefert 401
    const unauthApi = await worker.fetch(new Request("https://sports-live-hub.kuestenzuastand.workers.dev/api/v1/health"), env);
    expect(unauthApi.status).toBe(401);

    // Falsches Passwort -> 401
    const badLogin = await worker.fetch(
      new Request("https://sports-live-hub.kuestenzuastand.workers.dev/_auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "falsch" }),
      }),
      env,
    );
    expect(badLogin.status).toBe(401);

    // Korrektes Passwort -> Set-Cookie + 200 (JSON)
    const goodLogin = await worker.fetch(
      new Request("https://sports-live-hub.kuestenzuastand.workers.dev/_auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "freunde-passwort" }),
      }),
      env,
    );
    expect(goodLogin.status).toBe(200);
    const setCookie = goodLogin.headers.get("Set-Cookie") ?? "";
    expect(setCookie).toContain("slh_auth=");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");

    const cookiePair = setCookie.split(";")[0];
    expect(extractCookieValue(cookiePair)).toBeTruthy();

    // Mit gültigem Cookie: API antwortet 200 + private Cache + noindex
    const authedApi = await worker.fetch(
      new Request("https://sports-live-hub.kuestenzuastand.workers.dev/api/v1/health", {
        headers: { Cookie: cookiePair },
      }),
      env,
    );
    expect(authedApi.status).toBe(200);
    expect(authedApi.headers.get("Cache-Control")).toContain("private");
    expect(authedApi.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

    // Logout löscht das Cookie
    const logout = await worker.fetch(
      new Request("https://sports-live-hub.kuestenzuastand.workers.dev/_auth/logout", {
        method: "POST",
      }),
      env,
    );
    expect(logout.status).toBe(303);
    expect(logout.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });

  it("fails closed on production when ACCESS_PASSWORD is missing", async () => {
    const resp = await worker.fetch(new Request("https://sports-live-hub.kuestenzuastand.workers.dev/"), {});
    expect(resp.status).toBe(503);
    expect(await resp.text()).toContain("ACCESS_PASSWORD");
  });
});
