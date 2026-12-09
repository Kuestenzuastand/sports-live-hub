export type LiveDataMode = "live" | "standby" | "archive";

interface Props {
  mode: LiveDataMode;
  isFetching: boolean;
  lastUpdatedIso: string | null;
  pollIntervalSec: number | null;
  sourceLabel: string;
  detailText?: string;
  onRefresh: () => void;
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
}: Props) {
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
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "0.65rem",
        padding: "0.6rem 0.9rem",
        marginBottom: "0.85rem",
        background: bgColor,
        border: `1px solid ${borderColor}`,
        borderRadius: "12px",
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

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.6rem" }}>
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

        <button
          className="btn"
          style={{ fontSize: "0.76rem", padding: "0.28rem 0.65rem" }}
          onClick={onRefresh}
          disabled={isFetching}
        >
          ↻ Aktualisieren
        </button>
      </div>
    </div>
  );
}
