import { useEffect, useMemo, useState } from "react";
import type { F1TeamRadioItem } from "../../../shared/formula1";
import { IconRadio } from "../../components/Icons";
import { getF1TeamRadio } from "../../lib/api";
import type { F1DriverMarker } from "./f1Markers";

interface Props {
  sessionKey: number;
  driverA: number;
  driverB: number;
  getMarker: (driverNumber: number) => F1DriverMarker | undefined;
}

export function TeamRadioPanel({ sessionKey, driverA, driverB, getMarker }: Props) {
  const [items, setItems] = useState<F1TeamRadioItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<"all" | "marked" | "ab">("all");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getF1TeamRadio(sessionKey)
      .then((res) => {
        if (!cancelled) {
          setItems(res.items);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sessionKey]);

  const filtered = useMemo(() => {
    if (filterMode === "ab") {
      return items.filter((it) => it.driverNumber === driverA || it.driverNumber === driverB);
    }
    if (filterMode === "marked") {
      return items.filter((it) => {
        const mk = getMarker(it.driverNumber);
        return Boolean(mk?.isFavorite || mk?.color);
      });
    }
    return items;
  }, [items, filterMode, driverA, driverB, getMarker]);

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">
            <IconRadio size={15} /> Boxenfunk (Team Radio)
            <span className="pill muted num">{filtered.length} Clips</span>
          </h3>
          <div className="muted-text" style={{ fontSize: "0.73rem", marginTop: "0.14rem" }}>
            OpenF1 Fahrer-Ingenieur-Funksprüche (neueste zuerst)
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
          <button
            type="button"
            className={`btn ${filterMode === "all" ? "primary" : ""}`}
            style={{ fontSize: "0.76rem", padding: "0.28rem 0.6rem" }}
            onClick={() => setFilterMode("all")}
          >
            Alle ({items.length})
          </button>
          <button
            type="button"
            className={`btn ${filterMode === "marked" ? "primary" : ""}`}
            style={{ fontSize: "0.76rem", padding: "0.28rem 0.6rem" }}
            onClick={() => setFilterMode("marked")}
          >
            ★ Markierte
          </button>
          <button
            type="button"
            className={`btn ${filterMode === "ab" ? "primary" : ""}`}
            style={{ fontSize: "0.76rem", padding: "0.28rem 0.6rem" }}
            onClick={() => setFilterMode("ab")}
          >
            Nur A / B
          </button>
        </div>
      </div>

      {error && <div className="err-banner">Teamfunk-Fehler: {error}</div>}

      {loading ? (
        <div className="muted-text" style={{ padding: "1.2rem 0" }}>
          Lade OpenF1 Boxenfunk-Aufnahmen…
        </div>
      ) : filtered.length === 0 ? (
        <div className="muted-text" style={{ padding: "1.2rem 0", fontSize: "0.84rem" }}>
          {filterMode === "marked"
            ? "Für deine markierten Fahrer wurden in dieser Session keine Funk-Clips gefunden (markiere Fahrer im Timing Tower mit ★ oder Farbe)."
            : "Für diese Session sind keine Team-Radio-Aufnahmen verfügbar."}
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))",
            gap: "0.65rem",
            maxHeight: "560px",
            overflowY: "auto",
            paddingRight: "0.2rem",
          }}
        >
          {filtered.slice(0, 50).map((it, idx) => {
            const mk = getMarker(it.driverNumber);
            const accent = mk?.color ?? (mk?.isFavorite ? "#facc15" : it.teamColour);
            const timeStr = it.date
              ? new Date(it.date).toLocaleTimeString("de-DE", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })
              : "—";
            return (
              <div
                key={`${it.driverNumber}-${it.date}-${idx}`}
                style={{
                  padding: "0.65rem 0.75rem",
                  background: mk?.color ? `${mk.color}16` : "var(--bg-elev)",
                  border: `1px solid ${mk?.color ? `${mk.color}88` : "var(--border)"}`,
                  borderLeft: `4px solid ${accent}`,
                  borderRadius: "10px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.45rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
                    {mk?.isFavorite && <span style={{ color: "#fde047" }}>★</span>}
                    <strong className="num">{it.acronym}</strong>
                    <span className="muted-text" style={{ fontSize: "0.75rem" }}>
                      {it.fullName}
                    </span>
                    {mk?.label && (
                      <span
                        style={{
                          fontSize: "0.66rem",
                          fontWeight: 800,
                          padding: "0.05rem 0.35rem",
                          borderRadius: "4px",
                          background: accent,
                          color: "#090d16",
                        }}
                      >
                        {mk.label}
                      </span>
                    )}
                  </div>
                  <div className="num muted-text" style={{ fontSize: "0.72rem", whiteSpace: "nowrap" }}>
                    {it.lapNumber ? `R${it.lapNumber} · ` : ""}
                    {timeStr}
                  </div>
                </div>

                <audio
                  controls
                  preload="none"
                  src={it.recordingUrl}
                  style={{ width: "100%", height: "32px" }}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
