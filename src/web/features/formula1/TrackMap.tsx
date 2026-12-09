import { useEffect, useMemo, useState } from "react";
import type { F1TimingRow, F1TrackMapPayload } from "../../../shared/formula1";
import { getF1TrackMap } from "../../lib/api";

interface Props {
  sessionKey: number;
  selectedLap: number;
  timingRows: F1TimingRow[];
  driverA: number;
  driverB: number;
  trackStatus: string;
  onSelectDriverA: (driverNumber: number) => void;
  onSelectDriverB: (driverNumber: number) => void;
}

export function TrackMap({
  sessionKey,
  selectedLap,
  timingRows,
  driverA,
  driverB,
  trackStatus,
  onSelectDriverA,
  onSelectDriverB,
}: Props) {
  const [mapData, setMapData] = useState<F1TrackMapPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showAllLabels, setShowAllLabels] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getF1TrackMap(sessionKey, Math.max(1, selectedLap))
      .then((res) => {
        if (!cancelled) {
          setMapData(res);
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
  }, [sessionKey, selectedLap]);

  // Position aus TimingRow ergänzen & sortieren (A/B zuletzt rendern, damit sie immer oben liegen!)
  const enrichedCars = useMemo(() => {
    if (!mapData) return [];
    const posByDriver = new Map<number, number>();
    for (const r of timingRows) {
      posByDriver.set(r.driver.driverNumber, r.position);
    }
    return mapData.cars
      .map((c) => ({
        ...c,
        position: posByDriver.get(c.driverNumber) ?? c.position,
      }))
      .sort((a, b) => {
        const aFocus = a.driverNumber === driverA || a.driverNumber === driverB ? 1 : 0;
        const bFocus = b.driverNumber === driverA || b.driverNumber === driverB ? 1 : 0;
        if (aFocus !== bFocus) return aFocus - bFocus;
        return (b.position ?? 99) - (a.position ?? 99);
      });
  }, [mapData, timingRows, driverA, driverB]);

  // Streckenkontur in 3 Sektoren (S1 Cyan, S2 Gelb, S3 Lila) aufteilen
  const sectorPaths = useMemo(() => {
    const pts = mapData?.outline ?? [];
    if (pts.length < 6) return { full: "", s1: "", s2: "", s3: "" };
    const toStr = (arr: typeof pts) => arr.map((p) => `${p.x},${p.y}`).join(" ");
    const n = pts.length;
    const i1 = Math.floor(n / 3);
    const i2 = Math.floor((2 * n) / 3);
    return {
      full: toStr([...pts, pts[0]]),
      s1: toStr(pts.slice(0, i1 + 1)),
      s2: toStr(pts.slice(i1, i2 + 1)),
      s3: toStr([...pts.slice(i2), pts[0]]),
    };
  }, [mapData]);

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">
            🗺️ Live Trackmap – {mapData?.circuitName ?? "Circuit"}
            <span className="pill blue num">Runde {selectedLap}</span>
          </h3>
          <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "0.14rem" }}>
            {enrichedCars.length} Fahrzeuge auf der Strecke · Klick = Fahrer A · Shift+Klick = Fahrer B
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
          <span
            className={`pill ${
              trackStatus === "GREEN"
                ? "green"
                : trackStatus === "RED"
                  ? "red"
                  : "yellow"
            }`}
          >
            {trackStatus}
          </span>
          <button
            className="btn"
            style={{ fontSize: "0.74rem", padding: "0.24rem 0.55rem" }}
            onClick={() => setShowAllLabels((s) => !s)}
          >
            {showAllLabels ? "Nur Top/A/B" : "Alle Kürzel"}
          </button>
        </div>
      </div>

      {error && <div className="err-banner">Trackmap-Fehler: {error}</div>}

      <div
        style={{
          background: "radial-gradient(circle at 50% 45%, #111c33 0%, #070b14 100%)",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          padding: "0.45rem",
          position: "relative",
        }}
      >
        {loading && !mapData ? (
          <div className="muted-text center" style={{ padding: "4.5rem 1rem", fontSize: "0.85rem" }}>
            Lade echte Streckenkontur &amp; 22 Fahrzeug-Positionen von OpenF1…
          </div>
        ) : mapData && mapData.outline.length > 0 ? (
          <svg viewBox="0 0 520 360" width="100%" style={{ display: "block", height: "auto" }}>
            {/* Asphalt-Streckenband */}
            <polyline
              points={sectorPaths.full}
              fill="none"
              stroke="#1e293b"
              strokeWidth="15"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <polyline
              points={sectorPaths.full}
              fill="none"
              stroke="#334155"
              strokeWidth="9"
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {/* Sektor-Farbakzente (S1, S2, S3) */}
            <polyline
              points={sectorPaths.s1}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.6"
              strokeOpacity="0.85"
              strokeLinejoin="round"
            />
            <polyline
              points={sectorPaths.s2}
              fill="none"
              stroke="#facc15"
              strokeWidth="2.6"
              strokeOpacity="0.85"
              strokeLinejoin="round"
            />
            <polyline
              points={sectorPaths.s3}
              fill="none"
              stroke="#c084fc"
              strokeWidth="2.6"
              strokeOpacity="0.85"
              strokeLinejoin="round"
            />

            {/* Start/Ziel-Marker */}
            {mapData.startPoint && (
              <g transform={`translate(${mapData.startPoint.x}, ${mapData.startPoint.y})`}>
                <circle r="7" fill="#090d16" stroke="#f8fafc" strokeWidth="2" />
                <text
                  x="11"
                  y="-7"
                  fill="#f8fafc"
                  fontSize="9"
                  fontWeight="800"
                  fontFamily="monospace"
                >
                  S/F
                </text>
              </g>
            )}

            {/* Alle 22 Fahrer auf ihrer echten Streckenposition */}
            {enrichedCars.map((car) => {
              const isA = car.driverNumber === driverA;
              const isB = car.driverNumber === driverB;
              const isTop3 = car.position !== null && car.position <= 3;
              const showLabel = showAllLabels || isA || isB || isTop3;

              return (
                <g
                  key={car.driverNumber}
                  transform={`translate(${car.x}, ${car.y})`}
                  style={{ cursor: "pointer" }}
                  onClick={(e) => {
                    if (e.shiftKey) onSelectDriverB(car.driverNumber);
                    else onSelectDriverA(car.driverNumber);
                  }}
                >
                  <title>
                    {car.position ? `P${car.position} ` : ""}
                    {car.acronym} (#{car.driverNumber}) – Klick = A, Shift+Klick = B
                  </title>

                  {/* Halo für Fahrer A (Cyan) & Fahrer B (Orange) */}
                  {(isA || isB) && (
                    <circle
                      r="11"
                      fill="none"
                      stroke={isA ? "#38bdf8" : "#fb923c"}
                      strokeWidth="2.4"
                      opacity="0.95"
                    />
                  )}

                  {/* Auto-Punkt in Teamfarbe */}
                  <circle
                    r={isA || isB ? 6.5 : 5}
                    fill={car.teamColour}
                    stroke="#070b14"
                    strokeWidth="1.6"
                  />

                  {showLabel && (
                    <g transform="translate(8, -7)">
                      <rect
                        x="-2"
                        y="-9"
                        width={car.position ? 44 : 29}
                        height="13"
                        rx="3.5"
                        fill={isA ? "#082f49" : isB ? "#431407" : "#090f1e"}
                        stroke={isA ? "#38bdf8" : isB ? "#fb923c" : car.teamColour}
                        strokeWidth="0.9"
                        opacity="0.92"
                      />
                      <text
                        x="1"
                        y="1"
                        fill="#f8fafc"
                        fontSize="8.5"
                        fontWeight="800"
                        fontFamily="monospace"
                      >
                        {car.position ? `${car.position}.` : ""}
                        {car.acronym}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        ) : (
          <div className="muted-text center" style={{ padding: "3rem 1rem", fontSize: "0.84rem" }}>
            Für diese Runde sind keine GPS-Positionsdaten verfügbar.
          </div>
        )}
      </div>

      {/* Sektor-Legende */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.5rem",
          marginTop: "0.6rem",
          fontSize: "0.74rem",
          color: "var(--muted)",
        }}
      >
        <div>
          <span style={{ color: "#38bdf8" }}>━━</span> Sektor 1 ·{" "}
          <span style={{ color: "#facc15" }}>━━</span> Sektor 2 ·{" "}
          <span style={{ color: "#c084fc" }}>━━</span> Sektor 3
        </div>
        <div>
          <span style={{ color: "#38bdf8" }}>●</span> Fahrer A ·{" "}
          <span style={{ color: "#fb923c" }}>●</span> Fahrer B
        </div>
      </div>
    </div>
  );
}
