import { useCallback, useEffect, useRef, useState } from "react";
import {
  selectDelayedSnapshot,
  type TimestampedSnapshot,
} from "../../shared/delay-buffer";

export { selectDelayedSnapshot, type TimestampedSnapshot };

export interface SecondScreenPrefs {
  tvDelaySec: number;
  audioAlertsEnabled: boolean;
  tvMode: boolean;
}

export interface AlertNotice {
  id: string;
  kind: "favorite" | "safety" | "pit";
  title: string;
  detail?: string;
  createdAt: number;
}

const PREFS_STORAGE_KEY = "sports-live-hub:second-screen:v1";

function loadPrefs(): SecondScreenPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { tvDelaySec: 0, audioAlertsEnabled: false, tvMode: false };
    const parsed = JSON.parse(raw) as Partial<SecondScreenPrefs>;
    return {
      tvDelaySec:
        typeof parsed.tvDelaySec === "number" && Number.isFinite(parsed.tvDelaySec)
          ? Math.max(0, Math.min(60, Math.round(parsed.tvDelaySec)))
          : 0,
      audioAlertsEnabled: Boolean(parsed.audioAlertsEnabled),
      tvMode: Boolean(parsed.tvMode),
    };
  } catch {
    return { tvDelaySec: 0, audioAlertsEnabled: false, tvMode: false };
  }
}

export function useSecondScreenPrefs() {
  const [prefs, setPrefs] = useState<SecondScreenPrefs>(() => loadPrefs());

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors
    }
  }, [prefs]);

  const setTvDelaySec = useCallback((sec: number) => {
    const clamped = Math.max(0, Math.min(60, Math.round(sec)));
    setPrefs((p) => ({ ...p, tvDelaySec: clamped }));
  }, []);

  const toggleAudioAlerts = useCallback(() => {
    setPrefs((p) => {
      const next = !p.audioAlertsEnabled;
      if (next) {
        playAlertTone("favorite");
      }
      return { ...p, audioAlertsEnabled: next };
    });
  }, []);

  const toggleTvMode = useCallback(() => {
    setPrefs((p) => ({ ...p, tvMode: !p.tvMode }));
  }, []);

  return {
    prefs,
    setTvDelaySec,
    toggleAudioAlerts,
    toggleTvMode,
  };
}

/**
 * Spielt einen dezenten, synthetisierten Web-Audio-Hinweiston (keine externen Dateien nötig).
 */
export function playAlertTone(kind: "favorite" | "safety" | "pit"): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      kind === "safety"
        ? [523.25, 659.25, 523.25] // C5-E5-C5 Aufmerksamkeitston
        : kind === "pit"
          ? [440, 587.33] // A4-D5 Boxenstopp-Ping
          : [587.33, 880]; // D5-A5 Favoriten-Chime

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === "safety" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.2);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Browser blockiert Audio ohne Interaktion – still ignorieren
  }
}

/**
 * Puffert eingehende Live-Daten um `delaySec` Sekunden, um TV-/Stream-Verzögerungen
 * (Sky, ORF, DAZN, F1TV) exakt auszugleichen und Spoiler zu verhindern.
 */
export function useTvDelayBuffer<T>(
  liveData: T | null,
  delaySec: number,
  isLive: boolean,
  resetKey: string,
): {
  displayedData: T | null;
  pendingSnapshots: number;
  isHoldingForDelay: boolean;
} {
  const bufferRef = useRef<TimestampedSnapshot<T>[]>([]);
  const [tickMs, setTickMs] = useState<number>(() => Date.now());

  // Bei Event-/Session-Wechsel Puffer leeren
  useEffect(() => {
    bufferRef.current = [];
  }, [resetKey]);

  // Neue Daten in den Puffer legen
  useEffect(() => {
    if (!liveData) return;
    const now = Date.now();
    const buf = bufferRef.current;
    // Nicht duplizieren wenn exakt dieselbe Referenz
    if (buf.length > 0 && buf[buf.length - 1].data === liveData) return;
    buf.push({ receivedAt: now, data: liveData });
    // Maximal 90 Sekunden bzw. 120 Snapshots vorhalten
    if (buf.length > 120) {
      buf.splice(0, buf.length - 120);
    }
    setTickMs(now);
  }, [liveData]);

  // Sekündlicher Tick solange Delay im Live-Betrieb aktiv ist
  useEffect(() => {
    if (!isLive || delaySec <= 0) return;
    const id = window.setInterval(() => setTickMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isLive, delaySec]);

  if (!isLive || delaySec <= 0) {
    return {
      displayedData: liveData,
      pendingSnapshots: 0,
      isHoldingForDelay: false,
    };
  }

  const res = selectDelayedSnapshot(bufferRef.current, tickMs, delaySec);
  return {
    displayedData: res.data ?? liveData,
    pendingSnapshots: res.pendingCount,
    isHoldingForDelay: !res.ready && bufferRef.current.length > 0,
  };
}
