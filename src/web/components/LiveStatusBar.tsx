import type { ReactNode } from "react";
import type { AlertNotice } from "../lib/secondScreen";
import { IconBell, IconRefresh, IconX } from "./Icons";

export type LiveDataMode = "live" | "standby" | "archive";

interface Props {
  mode: LiveDataMode;
  isFetching: boolean;
  lastUpdatedIso: string | null;
  pollIntervalSec: number | null;
  tvDelaySec?: number;
  pendingSnapshots?: number;
  isHoldingForDelay?: boolean;
  onRefresh: () => void;
  activeAlert?: AlertNotice | null;
  onDismissAlert?: () => void;
  /** Event-/Session-Selector & Zusatz-Steuerung direkt integriert (kein doppelter Balken) */
  controls?: ReactNode;
  rightControls?: ReactNode;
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
 * Kompakte Broadcast-Telemetrie-Leiste: vereint Live-Status, Event-/Session-Auswahl,
 * Abrufzeitpunkt und Sync-Indikator in einer einzigen ruhigen Zeile.
 */
export function LiveStatusBar({
  mode,
  isFetching,
  lastUpdatedIso,
  pollIntervalSec,
  tvDelaySec = 0,
  pendingSnapshots = 0,
  isHoldingForDelay = false,
  onRefresh,
  activeAlert,
  onDismissAlert,
  controls,
  rightControls,
}: Props) {
  return (
    <>
      <div className={`telemetry-strip mode-${mode}`}>
        <div className="telemetry-strip-left">
          {mode === "live" ? (
            <span className="status-badge live">
              <span className="pulse-dot" /> Live
            </span>
          ) : mode === "standby" ? (
            <span className="status-badge standby">
              <span className="pulse-dot" /> Standby
            </span>
          ) : (
            <span className="status-badge archive">Archiv</span>
          )}

          {controls && (
            <>
              <span className="strip-divider" />
              {controls}
            </>
          )}
        </div>

        <div className="telemetry-strip-right">
          {rightControls}

          {tvDelaySec > 0 && mode === "live" && (
            <span className="pill blue num" title="TV-Delay Spoiler-Schutz aktiv">
              -{tvDelaySec}s {isHoldingForDelay ? "Puffert" : `(${pendingSnapshots})`}
            </span>
          )}

          <span
            className="num muted-text"
            style={{ fontSize: "0.73rem" }}
            title={pollIntervalSec ? `Automatischer Abruf alle ${pollIntervalSec}s` : "Archiv-Ansicht"}
          >
            {isFetching ? (
              <span style={{ color: "var(--sport-accent)" }}>Lädt…</span>
            ) : (
              <>
                {formatTimeDe(lastUpdatedIso)}
                {pollIntervalSec ? ` · ${pollIntervalSec}s` : ""}
              </>
            )}
          </span>

          <button
            type="button"
            className="btn"
            style={{ padding: "0.3rem 0.5rem" }}
            onClick={onRefresh}
            disabled={isFetching}
            title="Daten jetzt aktualisieren"
          >
            <IconRefresh size={13} />
          </button>
        </div>
      </div>

      {activeAlert && (
        <div className="alert-toast">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <IconBell size={14} style={{ color: "var(--sport-accent)" }} />
            <strong>{activeAlert.title}</strong>
            {activeAlert.detail && (
              <span className="muted-text">{activeAlert.detail}</span>
            )}
          </div>
          {onDismissAlert && (
            <button
              type="button"
              className="btn"
              style={{ padding: "0.15rem 0.35rem" }}
              onClick={onDismissAlert}
            >
              <IconX size={12} />
            </button>
          )}
        </div>
      )}
    </>
  );
}
