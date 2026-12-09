import { useState } from "react";
import { MARKER_COLOR_PRESETS, type JumperMarker } from "./markers";

interface Props {
  name: string;
  marker?: JumperMarker;
  onToggleFavorite: (name: string) => void;
  onSetCustomColor: (name: string, color: string | null, label?: string) => void;
}

/**
 * Kompakte Marker-Steuerung pro Springer:
 * - ★ Favoriten-Stern (Gold)
 * - 🎨 Farb-Marker mit Presets + freiem Farbwähler (<input type="color">) + optionalem Etikett
 */
export function MarkerControls({
  name,
  marker,
  onToggleFavorite,
  onSetCustomColor,
}: Props) {
  const [open, setOpen] = useState(false);
  const [customHex, setCustomHex] = useState(marker?.color ?? "#f43f5e");
  const [tagInput, setTagInput] = useState(marker?.label ?? "");

  return (
    <div style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: "3px" }}>
      {/* Favoriten-Stern */}
      <button
        type="button"
        className="btn"
        onClick={() => onToggleFavorite(name)}
        title={marker?.isFavorite ? "Aus Favoriten entfernen" : "Als Favorit markieren"}
        style={{
          padding: "0.1rem 0.34rem",
          fontSize: "0.82rem",
          borderColor: marker?.isFavorite ? "#facc15" : undefined,
          background: marker?.isFavorite ? "rgba(250, 204, 21, 0.2)" : undefined,
          color: marker?.isFavorite ? "#fde047" : "var(--muted)",
        }}
      >
        {marker?.isFavorite ? "★" : "☆"}
      </button>

      {/* Frei wählbarer Farb-Marker */}
      <button
        type="button"
        className="btn"
        onClick={() => {
          setCustomHex(marker?.color ?? "#f43f5e");
          setTagInput(marker?.label ?? "");
          setOpen((v) => !v);
        }}
        title={marker?.color ? `Farb-Marker ändern (${marker.label || marker.color})` : "Eigene Marker-Farbe wählen"}
        style={{
          padding: "0.1rem 0.32rem",
          fontSize: "0.74rem",
          borderColor: marker?.color ?? undefined,
          background: marker?.color ? `${marker.color}30` : undefined,
        }}
      >
        <span
          style={{
            display: "inline-block",
            width: "10px",
            height: "10px",
            borderRadius: "50%",
            background: marker?.color ?? "transparent",
            border: `1.5px solid ${marker?.color ?? "#94a3b8"}`,
          }}
        />
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            marginTop: "6px",
            zIndex: 60,
            width: "225px",
            padding: "0.7rem",
            background: "#0b1324",
            border: "1px solid var(--border-bright)",
            borderRadius: "10px",
            boxShadow: "0 14px 36px rgba(0,0,0,0.65)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.45rem" }}>
            <strong style={{ fontSize: "0.78rem", color: "var(--text)" }}>{name}</strong>
            <button
              type="button"
              className="btn"
              style={{ padding: "0.05rem 0.35rem", fontSize: "0.72rem" }}
              onClick={() => setOpen(false)}
            >
              ✕
            </button>
          </div>

          <div className="muted-text" style={{ fontSize: "0.7rem", marginBottom: "0.35rem" }}>
            Schnellfarbe wählen:
          </div>
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "0.55rem" }}>
            {MARKER_COLOR_PRESETS.map((p) => (
              <button
                key={p.hex}
                type="button"
                title={p.name}
                onClick={() => {
                  setCustomHex(p.hex);
                  onSetCustomColor(name, p.hex, tagInput);
                }}
                style={{
                  width: "22px",
                  height: "22px",
                  borderRadius: "50%",
                  background: p.hex,
                  border: customHex === p.hex ? "2.5px solid #fff" : "1px solid rgba(255,255,255,0.25)",
                  cursor: "pointer",
                }}
              />
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", marginBottom: "0.5rem" }}>
            <label className="muted-text" style={{ fontSize: "0.72rem", whiteSpace: "nowrap" }}>
              Eigene Farbe:
            </label>
            <input
              type="color"
              value={customHex}
              onChange={(e) => setCustomHex(e.target.value)}
              style={{
                width: "34px",
                height: "24px",
                padding: 0,
                border: "1px solid var(--border-bright)",
                borderRadius: "4px",
                background: "transparent",
                cursor: "pointer",
              }}
            />
            <span className="num muted-text" style={{ fontSize: "0.7rem" }}>
              {customHex}
            </span>
          </div>

          <input
            type="text"
            placeholder="Label (z. B. Rivale, Tippspiel)"
            value={tagInput}
            maxLength={18}
            onChange={(e) => setTagInput(e.target.value)}
            style={{ width: "100%", fontSize: "0.76rem", padding: "0.3rem 0.5rem", marginBottom: "0.5rem" }}
          />

          <div style={{ display: "flex", gap: "0.4rem", justifyContent: "space-between" }}>
            <button
              type="button"
              className="btn primary"
              style={{ fontSize: "0.74rem", padding: "0.26rem 0.55rem", flex: 1, justifyContent: "center" }}
              onClick={() => {
                onSetCustomColor(name, customHex, tagInput);
                setOpen(false);
              }}
            >
              Speichern
            </button>
            {marker?.color && (
              <button
                type="button"
                className="btn"
                style={{ fontSize: "0.74rem", padding: "0.26rem 0.5rem", color: "#fca5a5" }}
                onClick={() => {
                  onSetCustomColor(name, null);
                  setOpen(false);
                }}
              >
                Löschen
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
