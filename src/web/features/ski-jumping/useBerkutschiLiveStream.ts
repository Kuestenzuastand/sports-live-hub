import { useEffect, useRef, useState } from "react";
import type { CurrentJumperState, StartLightStatus } from "../../../shared/ski-jumping";
import {
  WindFlightReconstructor,
  type FlightReconstructionSnapshot,
} from "../../../shared/wind-reconstruction";

export type BerkutschiStreamStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "unavailable";

export interface LiveStreamJumperPatch {
  bib: number | null;
  name: string | null;
  nation: string | null;
  light: StartLightStatus | null;
  gate: number | null;
  toBeatMeters: number | null;
  windMs: number | null;
  windComp: number | null;
  speedKmh: number | null;
  lastDistM: number | null;
  receivedAtMs: number;
}

export interface UseBerkutschiLiveStreamResult {
  status: BerkutschiStreamStatus;
  packetsReceived: number;
  flightReconstruction: FlightReconstructionSnapshot;
  livePatch: LiveStreamJumperPatch | null;
}

interface RawBkCurrent {
  bib?: string | number | null;
  firstname?: string | null;
  lastname?: string | null;
  nat?: string | null;
  gate?: string | number | null;
  gatesnumber?: string | number | null;
  dtb1?: string | number | null;
  wind?: { wind?: string | number | null; compensation?: string | number | null } | null;
  speed?: { speed?: string | number | null } | null;
  length?: { length?: string | number | null } | null;
}

function toNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const cleaned = v.replace(/[^\d.,+-]/g, "").replace(",", ".");
  if (!cleaned || cleaned === "-" || cleaned === "+") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function toBib(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const digits = v.replace(/[^\d]/g, "");
  return digits ? Number(digits) : null;
}

function toLight(raw: unknown): StartLightStatus | null {
  const s = String(raw ?? "").toLowerCase();
  if (s.includes("green")) return "green";
  if (s.includes("yellow") || s.includes("orange")) return "yellow";
  if (s.includes("red")) return "red";
  return null;
}

function formatBkName(first?: string | null, last?: string | null): string | null {
  const f = (first ?? "").trim();
  const l = (last ?? "")
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const full = [f, l].filter(Boolean).join(" ").trim();
  return full || null;
}

/**
 * Verbindet sich während laufender Live-Bewerbe direkt per ActionCable-WebSocket
 * (`wss://live.berkutschi.com/cable`, Channel `CompetitionChannel`) um jedes eingehende
 * Wind- & Telemetrie-Paket in Echtzeit (ohne 3-Sekunden-Polling-Raster) abzufangen und
 * direkt durch die `WindFlightReconstructor`-Zustandsmaschine zu schicken.
 */
export function useBerkutschiLiveStream(
  codex: string | null,
  isLiveActive: boolean,
  hillSize: number,
  httpJumper: CurrentJumperState | null,
): UseBerkutschiLiveStreamResult {
  const engineRef = useRef<WindFlightReconstructor>(new WindFlightReconstructor(hillSize));
  const lastCompletedRef = useRef<FlightReconstructionSnapshot | null>(null);
  const lastHillSizeRef = useRef<number>(hillSize);
  const [status, setStatus] = useState<BerkutschiStreamStatus>("idle");
  const [packetsReceived, setPacketsReceived] = useState<number>(0);
  const [livePatch, setLivePatch] = useState<LiveStreamJumperPatch | null>(null);
  const [flightReconstruction, setFlightReconstruction] = useState<FlightReconstructionSnapshot>(
    () => engineRef.current.getSnapshot(),
  );

  // Zwischen zwei Sprüngen (solange der nächste Springer noch am Balken sitzt) die
  // eingefrorenen Zonen des letzten Sprungs behalten, statt die Anzeige auszublenden!
  const applySnapshot = (snap: FlightReconstructionSnapshot) => {
    if (snap.hasLiveZoneReconstruction) {
      lastCompletedRef.current = snap;
      setFlightReconstruction(snap);
    } else if (snap.phase === "waiting" && lastCompletedRef.current?.hasLiveZoneReconstruction) {
      setFlightReconstruction(lastCompletedRef.current);
    } else {
      setFlightReconstruction(snap);
    }
  };

  // Bei Schanzen- oder Event-Wechsel Rekonstruktor sauber neu initialisieren
  useEffect(() => {
    if (lastHillSizeRef.current !== hillSize || !codex) {
      lastHillSizeRef.current = hillSize;
      engineRef.current = new WindFlightReconstructor(hillSize);
      lastCompletedRef.current = null;
      setFlightReconstruction(engineRef.current.getSnapshot());
    }
  }, [hillSize, codex]);

  useEffect(() => {
    engineRef.current = new WindFlightReconstructor(hillSize);
    lastCompletedRef.current = null;
    setFlightReconstruction(engineRef.current.getSnapshot());
    setPacketsReceived(0);
    setLivePatch(null);
  }, [codex, hillSize]);

  // Fallback-Feed: Wenn HTTP-Polling neue Wind-Ticks liefert (und WS z. B. nicht verbunden ist),
  // ebenfalls sauber durch dieselbe Zustandsmaschine laufen lassen.
  const lastHttpSigRef = useRef<string>("");
  useEffect(() => {
    if (!isLiveActive || !httpJumper || httpJumper.windMs === null) return;
    if (status === "connected") return; // WebSocket liefert feinere Echtzeit-Ticks
    const jumperKey = `${httpJumper.bib ?? ""}:${httpJumper.name}`;
    const sig = `${jumperKey}|${httpJumper.windMs}|${httpJumper.speedKmh ?? ""}|${httpJumper.lastDistM ?? ""}`;
    if (sig === lastHttpSigRef.current) return;
    lastHttpSigRef.current = sig;

    const snap = engineRef.current.pushTick({
      jumperKey,
      timestampMs: Date.now(),
      windAvgMs: httpJumper.windMs,
      hasTakeoffSpeed: httpJumper.speedKmh !== null,
      hasLanded: httpJumper.lastDistM !== null,
    });
    applySnapshot(snap);
  }, [isLiveActive, httpJumper, status]);

  // Direkter ActionCable WebSocket zu Berkutschi (`CompetitionChannel`)
  useEffect(() => {
    if (!codex || !isLiveActive || typeof window === "undefined" || typeof WebSocket === "undefined") {
      setStatus("idle");
      return;
    }

    const numericCodex = String(Number(codex.replace(/[^\d]/g, "")));
    if (!numericCodex || numericCodex === "0" || numericCodex === "NaN") {
      setStatus("idle");
      return;
    }

    const identifier = JSON.stringify({
      channel: "CompetitionChannel",
      fiscodex: numericCodex,
    });

    let ws: WebSocket | null = null;
    let closedByCleanup = false;
    let retryCount = 0;
    let retryTimer: number | null = null;

    const connect = () => {
      if (closedByCleanup) return;
      setStatus(retryCount === 0 ? "connecting" : "reconnecting");

      try {
        ws = new WebSocket("wss://live.berkutschi.com/cable", ["actioncable-v1-json"]);
      } catch {
        setStatus("unavailable");
        return;
      }

      ws.onmessage = (evt) => {
        try {
          const frame = JSON.parse(String(evt.data)) as {
            type?: string;
            identifier?: string;
            message?: {
              current?: RawBkCurrent | null;
              light?: string | null;
            };
          };

          if (frame.type === "welcome") {
            ws?.send(
              JSON.stringify({
                command: "subscribe",
                identifier,
              }),
            );
            return;
          }

          if (frame.type === "confirm_subscription") {
            retryCount = 0;
            setStatus("connected");
            return;
          }

          if (frame.type === "reject_subscription") {
            setStatus("unavailable");
            ws?.close();
            return;
          }

          if (frame.type === "ping" || !frame.message) return;

          const msg = frame.message;
          const now = Date.now();
          const cur = msg.current ?? null;
          const light = toLight(msg.light);

          if (cur || light) {
            setPacketsReceived((c) => c + 1);
          }

          if (cur) {
            const bib = toBib(cur.bib);
            const name = formatBkName(cur.firstname, cur.lastname);
            const windMs = toNum(cur.wind?.wind);
            const windComp = toNum(cur.wind?.compensation);
            const speedKmh = toNum(cur.speed?.speed);
            const lastDistM = toNum(cur.length?.length);
            const gate = toNum(cur.gate ?? cur.gatesnumber);
            const toBeatMeters = toNum(cur.dtb1);
            const nation = cur.nat ? String(cur.nat).toUpperCase() : null;

            setLivePatch({
              bib,
              name,
              nation,
              light,
              gate,
              toBeatMeters,
              windMs,
              windComp,
              speedKmh,
              lastDistM,
              receivedAtMs: now,
            });

            if (windMs !== null) {
              const jumperKey = `${bib ?? ""}:${name ?? "active"}`;
              const snap = engineRef.current.pushTick({
                jumperKey,
                timestampMs: now,
                windAvgMs: windMs,
                hasTakeoffSpeed: speedKmh !== null,
                hasLanded: lastDistM !== null,
              });
              applySnapshot(snap);
            }
          } else if (light) {
            setLivePatch((prev) => (prev ? { ...prev, light, receivedAtMs: now } : prev));
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        // Reconnect-Logik läuft sauber über onclose
      };

      ws.onclose = () => {
        if (closedByCleanup) return;
        retryCount += 1;
        if (retryCount > 5) {
          setStatus("unavailable");
          return;
        }
        setStatus("reconnecting");
        const delayMs = Math.min(15_000, 2000 * Math.pow(2, retryCount - 1));
        retryTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      try {
        ws?.close();
      } catch {
        // Ignore
      }
    };
  }, [codex, isLiveActive]);

  return {
    status,
    packetsReceived,
    flightReconstruction,
    livePatch,
  };
}
