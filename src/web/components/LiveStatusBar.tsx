import { useState } from "react";
import type { AlertNotice } from "../lib/secondScreen";

export type LiveDataMode = "live" | "standby" | "archive";

interface Props {
  mode: LiveDataMode;
  isFetching: boolean;
  lastUpdatedIso: string | null;
  pollIntervalSec: number | null;
  sourceLabel: string;
  detailText?: string;
  onRefresh: () => void;
  /** Second-Screen TV-Delay (Spoiler-Schutz) & Audio-Alerts */
  tvDelaySec?: number;
  onChangeTvDelaySec?: (sec: number) => void;
  pendingSnapshots?: number;
  isHoldingForDelay?: boolean;
  audioAlertsEnabled?: boolean;
  onToggleAudioAlerts?: () => void;
  activeAlert?: AlertNotice | null;
  onDismissAlert?: () => void;
}

function formatTimeDe(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * Klare, unübersehbare Status-Leiste, die jederzeit anzeigt, ob echte Live-Daten
 * gezogen werden, auf ein Live-Signal gewartet wird oder Archiv-Daten angezeigt werden.
 */
export function LiveStatusBar({
  mode,
  isFetching,
  lastUpdatedIso,
  pollIntervalSec,
  sourceLabel,
  detailText,
  onRefresh,
  tvDelaySec = 0,
  onChangeTvDelaySec,
  pendingSnapshots = 0,
  isHoldingForDelay = false,
  audioAlertsEnabled = false,
  onToggleAudioAlerts,
  activeAlert,
  onDismissAlert,
}: Props) {
  const [showDelayPanel, setShowDelayPanel] = useState(false);

  const borderColor =
    mode === "live"
      ? "rgba(239, 68, 68, 0.55)"
      : mode === "standby"
        ? "rgba(250, 204, 21, 0.45)"
        : "var(--border)";

  const bgColor =
    mode === "live"
      ? "linear-gradient(90deg, rgba(239,68,68,0.16) 0%, rgba(14,21,37,0.95) 45%)"
      : mode === "standby"
        ? "linear-gradient(90deg, rgba(250,204,21,0.12) 0%, rgba(14,21,37,0.95) 45%)"
        : "var(--bg-elev)";

  return (
    <div style={{ marginBottom: "0.85rem" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.65rem",
          padding: "0.6rem 0.9rem",
          background: bgColor,
          border: `1px solid ${borderColor}`,
          borderRadius: showDelayPanel ? "12px 12px 0 0" : "12px",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.6rem" }}>
          {mode === "live" ? (
            <span className="pill live" style={{ fontSize: "0.78rem", padding: "0.24rem 0.7rem" }}>
              <span className="pulse-dot" /> LIVE · ECHTZEIT-DATEN
            </span>
          ) : mode === "standby" ? (
            <span className="pill yellow" style={{ fontSize: "0.78rem", padding: "0.24rem 0.7rem" }}>
              <span className="pulse-dot" /> ANSTEHEND · WARTE AUF LIVE-SIGNAL
            </span>
          ) : (
            <span className="pill muted" style={{ fontSize: "0.78rem", padding: "0.24rem 0.7rem" }}>
              📦 ARCHIV · BEENDETER WETTKAMPF
            </span>
          )}

          <span style={{ fontSize: "0.82rem", color: "#cbd5e1", fontWeight: 600 }}>
            {sourceLabel}
          </span>

          {detailText && (
            <span className="muted-text" style={{ fontSize: "0.78rem" }}>
              · {detailText}
            </span>
          )}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.45rem" }}>
          {isFetching ? (
            <span className="pill blue" style={{ fontSize: "0.74rem" }}>
              <span className="pulse-dot" /> Ziehe Daten…
            </span>
          ) : (
            <span className="num muted-text" style={{ fontSize: "0.76rem" }}>
              Letzter Abruf: <strong style={{ color: "var(--text)" }}>{formatTimeDe(lastUpdatedIso)}</strong>
              {pollIntervalSec ? ` · Auto alle ${pollIntervalSec}s` : " · kein Auto-Abruf"}
            </span>
          )}

          {/* TV-Delay Spoiler-Schutz Button */}
          {onChangeTvDelaySec && (
            <button
              type="button"
              className={`btn ${tvDelaySec > 0 ? "active-live" : ""}`}
              style={{ fontSize: "0.74rem", padding: "0.26rem 0.6rem" }}
              onClick={() => setShowDelayPanel((v) => !v)}
              title="TV-/Stream-Verzögerung ausgleichen (Spoiler-Schutz)"
            >
              ⏱️ {tvDelaySec > 0 ? `TV-Sync -${tvDelaySec}s` : "TV-Delay 0s"}
              {tvDelaySec > 0 && mode === "live" && (
                <span className="num" style={{ opacity: 0.85, fontSize: "0.68rem" }}>
                  {isHoldingForDelay ? "(puffert…)" : `(${pendingSnapshots})`}
                </span>
              )}
            </button>
          )}

          {/* Audio-Alert Toggle */}
          {onToggleAudioAlerts && (
            <button
              type="button"
              className={`btn ${audioAlertsEnabled ? "active-live" : ""}`}
              style={{ fontSize: "0.74rem", padding: "0.26rem 0.6rem" }}
              onClick={onToggleAudioAlerts}
              title="Dezente Hinweistöne bei Favoriten-Start, Safety Car & Boxenstopps"
            >
              {audioAlertsEnabled ? "🔔 Alerts AN" : "🔕 Alerts AUS"}
            </button>
          )}

          <button
            type="button"
            className="btn"
            style={{ fontSize: "0.76rem", padding: "0.28rem 0.65rem" }}
            onClick={onRefresh}
            disabled={isFetching}
          >
            ↻ Aktualisieren
          </button>
        </div>
      </div>

      {/* Ausklappbarer TV-Delay Spoiler-Schutz-Regler */}
      {showDelayPanel && onChangeTvDelaySec && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            padding: "0.6rem 0.9rem",
            background: "#0a1120",
            border: `1px solid ${borderColor}`,
            borderTop: "none",
            borderRadius: "0 0 12px 12px",
            fontSize: "0.78rem",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.55rem" }}>
            <strong style={{ color: "#7dd3fc" }}>🛡️ TV-Delay / Spoiler-Schutz:</strong>
            <span className="muted-text">
              Verzögert Live-Updates exakt um den Versatz deines TV-/Stream-Bilds (Sky, ORF, DAZN, F1TV).
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
            {[0, 15, 25, 35, 45].map((preset) => (
              <button
                key={preset}
                type="button"
                className={`btn ${tvDelaySec === preset ? "primary" : ""}`}
                style={{ fontSize: "0.72rem", padding: "0.18rem 0.48rem" }}
                onClick={() => onChangeTvDelaySec(preset)}
              >
                {preset === 0 ? "Echtzeit" : `-${preset}s`}
              </button>
            ))}
            <input
              type="range"
              min={0}
              max={60}
              step={1}
              value={tvDelaySec}
              onChange={(e) => onChangeTvDelaySec(Number(e.target.value))}
              style={{ width: "120px" }}
            />
            <span className="num" style={{ minWidth: "36px", fontWeight: 700, color: tvDelaySec > 0 ? "#86efac" : "var(--muted)" }}>
              -{tvDelaySec}s
            </span>
          </div>
        </div>
      )}

      {/* Aktiver Audio-/Event-Hinweis (Toast) */}
      {activeAlert && (
        <div
          style={{
            marginTop: "0.55rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.6rem",
            padding: "0.5rem 0.85rem",
            borderRadius: "10px",
            background:
              activeAlert.kind === "safety"
                ? "rgba(250, 204, 21, 0.16)"
                : activeAlert.kind === "pit"
                  ? "rgba(56, 189, 248, 0.16)"
                  : "rgba(34, 197, 94, 0.16)",
            border: `1px solid ${
              activeAlert.kind === "safety"
                ? "rgba(250, 204, 21, 0.5)"
                : activeAlert.kind === "pit"
                  ? "rgba(56, 189, 248, 0.5)"
                  : "rgba(34, 197, 94, 0.5)"
            }`,
            fontSize: "0.82rem",
          }}
        >
          <div>
            <strong>🔔 {activeAlert.title}</strong>
            {activeAlert.detail && (
              <span className="muted-text" style={{ marginLeft: "0.5rem" }}>
                {activeAlert.detail}
              </span>
            )}
          </div>
          {onDismissAlert && (
            <button
              type="button"
              className="btn"
              style={{ fontSize: "0.7rem", padding: "0.14rem 0.45rem" }}
              onClick={onDismissAlert}
            >
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
}
