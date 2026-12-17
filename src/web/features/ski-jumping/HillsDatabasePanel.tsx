import { useMemo, useState } from "react";
import {
  SKI_JUMPING_HILLS,
  getHillTechnicalSpecs,
  type SkiJumpingHillProfile,
} from "../../../shared/hills";
import { IconMountain } from "../../components/Icons";

interface Props {
  activeHillId?: string;
  onPreviewHill?: (hill: SkiJumpingHillProfile) => void;
}

export function HillsDatabasePanel({ activeHillId, onPreviewHill }: Props) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "flying" | "large" | "normal">("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SKI_JUMPING_HILLS.filter((h) => {
      if (typeFilter === "flying" && !h.isSkiFlying) return false;
      if (typeFilter === "large" && (h.isSkiFlying || h.hillSize <= 112)) return false;
      if (typeFilter === "normal" && h.hillSize > 112) return false;
      if (
        q &&
        !h.place.toLowerCase().includes(q) &&
        !h.hillName.toLowerCase().includes(q) &&
        !h.country.toLowerCase().includes(q) &&
        !h.recordHolder.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [search, typeFilter]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <IconMountain size={16} /> Schanzen-Datenbank
              <span className="pill muted num">{filtered.length}</span>
            </h3>
            <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "2px" }}>
              K-Punkt, HS, Schanzenrekord, 95%-Coach-Limit, Anlauflänge &amp; FIS-Wind-/Gate-Faktoren
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", alignItems: "center" }}>
          <input
            type="text"
            placeholder="Schanze, Ort, Nation oder Rekordhalter suchen…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: "1 1 200px", minWidth: 0 }}
          />
          <div style={{ display: "flex", gap: "0.28rem", flexWrap: "wrap" }}>
            {[
              { id: "all", label: "Alle" },
              { id: "flying", label: "Skifliegen" },
              { id: "large", label: "Großschanze" },
              { id: "normal", label: "Normalschanze" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`btn ${typeFilter === f.id ? "primary" : ""}`}
                style={{ padding: "0.25rem 0.55rem", fontSize: "0.72rem" }}
                onClick={() => setTypeFilter(f.id as typeof typeFilter)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: "0.65rem" }}>
        {filtered.map((hill) => {
          const specs = getHillTechnicalSpecs(hill);
          const isCurrent = hill.id === activeHillId;
          return (
            <div
              key={hill.id}
              className="panel"
              style={{
                borderColor: isCurrent ? "var(--sport-accent)" : undefined,
                display: "flex",
                flexDirection: "column",
                gap: "0.55rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: "0.94rem" }}>{hill.hillName}</div>
                  <div className="muted-text num" style={{ fontSize: "0.73rem", marginTop: "2px" }}>
                    {hill.place} ({hill.country}) · {specs.categoryLabel}
                  </div>
                </div>
                <span className={`pill ${hill.isSkiFlying ? "purple" : "blue"} num`}>
                  K{hill.kPoint} / HS{hill.hillSize}
                </span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                  gap: "0.35rem",
                  fontSize: "0.74rem",
                }}
              >
                <div className="kpi-box" style={{ padding: "0.35rem 0.45rem" }}>
                  <div className="kpi-label">Rekord</div>
                  <div className="num" style={{ fontWeight: 800, color: "#fbbf24" }}>
                    {hill.recordMeters.toFixed(1)}m
                  </div>
                  <div className="muted-text" style={{ fontSize: "0.64rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {hill.recordHolder}
                  </div>
                </div>
                <div className="kpi-box" style={{ padding: "0.35rem 0.45rem" }}>
                  <div className="kpi-label">Anlauf / Tisch</div>
                  <div className="num" style={{ fontWeight: 700 }}>{specs.inrunLengthM.toFixed(1)}m</div>
                  <div className="muted-text num" style={{ fontSize: "0.64rem" }}>
                    {specs.takeoffAngleDeg}° · ~{specs.typicalTakeoffSpeedKmh} km/h
                  </div>
                </div>
                <div className="kpi-box" style={{ padding: "0.35rem 0.45rem" }}>
                  <div className="kpi-label">95% Coach</div>
                  <div className="num" style={{ fontWeight: 700, color: "#38bdf8" }}>
                    {specs.min95HsMeters.toFixed(1)}m
                  </div>
                  <div className="muted-text num" style={{ fontSize: "0.64rem" }}>
                    {specs.meterValue.toFixed(1)} Pkt/m
                  </div>
                </div>
              </div>

              <div
                className="num muted-text"
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "0.4rem",
                  fontSize: "0.7rem",
                }}
              >
                <span>
                  Wind: <strong style={{ color: "#4ce8a1" }}>+{specs.headwindFactor}</strong> /{" "}
                  <strong style={{ color: "#ff7a73" }}>-{specs.tailwindFactor}</strong> · Gate {specs.gateFactorPtsPerM}
                </span>
                {hill.hasWindNets && <span className="pill muted" style={{ fontSize: "0.6rem" }}>Windnetz</span>}
              </div>

              {onPreviewHill && (
                <button
                  type="button"
                  className="btn"
                  style={{ width: "100%", justifyContent: "center", fontSize: "0.74rem", marginTop: "auto" }}
                  onClick={() => onPreviewHill(hill)}
                >
                  Schanze im Live-Cockpit anzeigen
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
