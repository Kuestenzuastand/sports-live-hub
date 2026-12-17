import {
  computeTippspielLeaderboard,
  normalizeTipName,
  type TippspielPick,
  type TippspielResult,
  type TippspielStatePayload,
} from "../shared/tippspiel";
import type { SportId } from "../shared/sports";

type PickRow = {
  event_id: string;
  sport: string;
  event_label: string;
  event_date: string;
  lock_utc: string | null;
  player_key: string;
  player_name: string;
  p1: string;
  p2: string;
  p3: string;
  updated_at: string;
};

type ResultRow = {
  event_id: string;
  sport: string;
  event_label: string;
  event_date: string;
  p1: string;
  p2: string;
  p3: string;
  source: string;
  updated_at: string;
};

function jsonOut(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, private",
    },
  });
}

/**
 * SQLite-gestütztes Durable Object für das private Freunde-Tippspiel (Skispringen + Formel 1).
 * Läuft ohne Zusatz-Setup im Cloudflare Workers Free Plan (`new_sqlite_classes`).
 */
export class TippspielRoom {
  private readonly state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
    this.state.blockConcurrencyWhile(async () => {
      this.state.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS picks (
          event_id TEXT NOT NULL,
          player_key TEXT NOT NULL,
          sport TEXT NOT NULL,
          event_label TEXT NOT NULL,
          event_date TEXT NOT NULL,
          lock_utc TEXT,
          player_name TEXT NOT NULL,
          p1 TEXT NOT NULL,
          p2 TEXT NOT NULL,
          p3 TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (event_id, player_key)
        );
        CREATE TABLE IF NOT EXISTS results (
          event_id TEXT PRIMARY KEY,
          sport TEXT NOT NULL,
          event_label TEXT NOT NULL,
          event_date TEXT NOT NULL,
          p1 TEXT NOT NULL,
          p2 TEXT NOT NULL,
          p3 TEXT NOT NULL,
          source TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    });
  }

  private readState(): TippspielStatePayload {
    const pickRows = this.state.storage.sql
      .exec<PickRow>("SELECT * FROM picks ORDER BY event_date DESC, updated_at DESC")
      .toArray();
    const resRows = this.state.storage.sql
      .exec<ResultRow>("SELECT * FROM results ORDER BY event_date DESC, updated_at DESC")
      .toArray();

    const picks: TippspielPick[] = pickRows.map((r) => ({
      eventId: r.event_id,
      sport: (r.sport === "formula1" ? "formula1" : "ski-jumping") as SportId,
      eventLabel: r.event_label,
      eventDate: r.event_date,
      lockUtc: r.lock_utc ?? null,
      playerName: r.player_name,
      p1: r.p1,
      p2: r.p2,
      p3: r.p3,
      updatedAt: r.updated_at,
    }));

    const results: TippspielResult[] = resRows.map((r) => ({
      eventId: r.event_id,
      sport: (r.sport === "formula1" ? "formula1" : "ski-jumping") as SportId,
      eventLabel: r.event_label,
      eventDate: r.event_date,
      p1: r.p1,
      p2: r.p2,
      p3: r.p3,
      source: r.source === "auto" ? "auto" : "manual",
      updatedAt: r.updated_at,
    }));

    return {
      picks,
      results,
      leaderboard: computeTippspielLeaderboard(picks, results, "all"),
      updatedAt: new Date().toISOString(),
    };
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === "/state" && request.method === "GET") {
      return jsonOut(this.readState());
    }

    if (pathname === "/pick" && request.method === "POST") {
      const body = (await request.json().catch(() => null)) as Partial<TippspielPick> | null;
      if (!body) return jsonOut({ error: "Ungültiger Tipp-Payload" }, 400);

      const eventId = String(body.eventId ?? "").trim();
      const playerName = String(body.playerName ?? "").trim().slice(0, 32);
      const playerKey = normalizeTipName(playerName);
      const p1 = String(body.p1 ?? "").trim().slice(0, 64);
      const p2 = String(body.p2 ?? "").trim().slice(0, 64);
      const p3 = String(body.p3 ?? "").trim().slice(0, 64);
      const sport: SportId = body.sport === "formula1" ? "formula1" : "ski-jumping";
      const eventLabel = String(body.eventLabel ?? eventId).trim().slice(0, 120);
      const eventDate = String(body.eventDate ?? new Date().toISOString().slice(0, 10)).slice(0, 20);
      const lockUtc = body.lockUtc ? String(body.lockUtc) : null;

      if (!eventId || !playerKey || !p1 || !p2 || !p3) {
        return jsonOut({ error: "Bitte Name und alle 3 Podest-Tipps ausfüllen." }, 400);
      }

      if (
        normalizeTipName(p1) === normalizeTipName(p2) ||
        normalizeTipName(p1) === normalizeTipName(p3) ||
        normalizeTipName(p2) === normalizeTipName(p3)
      ) {
        return jsonOut({ error: "Bitte 3 verschiedene Athleten/Fahrer aufs Podest tippen." }, 400);
      }

      // Sperre prüfen: wenn offizielles Ergebnis vorliegt oder Startzeit > 2 Min. überschritten
      const existingRes = this.state.storage.sql
        .exec<{ event_id: string }>("SELECT event_id FROM results WHERE event_id = ?", eventId)
        .toArray();
      if (existingRes.length > 0) {
        return jsonOut({ error: "Dieser Bewerb ist bereits ausgewertet – Tipps sind gesperrt." }, 409);
      }
      if (lockUtc) {
        const lockMs = Date.parse(lockUtc);
        if (Number.isFinite(lockMs) && Date.now() > lockMs + 2 * 60_000) {
          return jsonOut({ error: "Tipp-Abgabe geschlossen (Bewerb hat bereits begonnen)." }, 409);
        }
      }

      const nowIso = new Date().toISOString();
      this.state.storage.sql.exec(
        `INSERT INTO picks (event_id, player_key, sport, event_label, event_date, lock_utc, player_name, p1, p2, p3, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(event_id, player_key) DO UPDATE SET
           event_label = excluded.event_label,
           event_date = excluded.event_date,
           lock_utc = excluded.lock_utc,
           player_name = excluded.player_name,
           p1 = excluded.p1,
           p2 = excluded.p2,
           p3 = excluded.p3,
           updated_at = excluded.updated_at`,
        eventId,
        playerKey,
        sport,
        eventLabel,
        eventDate,
        lockUtc,
        playerName,
        p1,
        p2,
        p3,
        nowIso,
      );

      return jsonOut(this.readState());
    }

    if (pathname === "/pick" && request.method === "DELETE") {
      const body = (await request.json().catch(() => null)) as {
        eventId?: string;
        playerName?: string;
      } | null;
      const eventId = String(body?.eventId ?? "").trim();
      const playerKey = normalizeTipName(String(body?.playerName ?? ""));
      if (!eventId || !playerKey) return jsonOut({ error: "eventId & playerName erforderlich" }, 400);

      const existingRes = this.state.storage.sql
        .exec<{ event_id: string }>("SELECT event_id FROM results WHERE event_id = ?", eventId)
        .toArray();
      if (existingRes.length > 0) {
        return jsonOut({ error: "Bereits ausgewertete Tipps können nicht gelöscht werden." }, 409);
      }

      this.state.storage.sql.exec(
        "DELETE FROM picks WHERE event_id = ? AND player_key = ?",
        eventId,
        playerKey,
      );
      return jsonOut(this.readState());
    }

    if (pathname === "/result" && request.method === "POST") {
      const body = (await request.json().catch(() => null)) as Partial<TippspielResult> | null;
      if (!body) return jsonOut({ error: "Ungültiges Ergebnis" }, 400);

      const eventId = String(body.eventId ?? "").trim();
      const p1 = String(body.p1 ?? "").trim().slice(0, 64);
      const p2 = String(body.p2 ?? "").trim().slice(0, 64);
      const p3 = String(body.p3 ?? "").trim().slice(0, 64);
      const sport: SportId = body.sport === "formula1" ? "formula1" : "ski-jumping";
      const eventLabel = String(body.eventLabel ?? eventId).trim().slice(0, 120);
      const eventDate = String(body.eventDate ?? new Date().toISOString().slice(0, 10)).slice(0, 20);
      const source = body.source === "auto" ? "auto" : "manual";

      if (!eventId || !p1 || !p2 || !p3) {
        return jsonOut({ error: "Bitte alle 3 offiziellen Podestplätze angeben." }, 400);
      }

      const nowIso = new Date().toISOString();
      this.state.storage.sql.exec(
        `INSERT INTO results (event_id, sport, event_label, event_date, p1, p2, p3, source, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(event_id) DO UPDATE SET
           event_label = excluded.event_label,
           event_date = excluded.event_date,
           p1 = excluded.p1,
           p2 = excluded.p2,
           p3 = excluded.p3,
           source = excluded.source,
           updated_at = excluded.updated_at`,
        eventId,
        sport,
        eventLabel,
        eventDate,
        p1,
        p2,
        p3,
        source,
        nowIso,
      );

      return jsonOut(this.readState());
    }

    return jsonOut({ error: "Not Found" }, 404);
  }
}
