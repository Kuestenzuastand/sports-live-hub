import type { SkiJumpingHillProfile } from "../../../shared/hills";
import type { SkiJumpingLivePayload, WindSensorReading } from "../../../shared/ski-jumping";

interface Props {
  data: SkiJumpingLivePayload;
  hill: SkiJumpingHillProfile;
  isSimulating: boolean;
}

function sensorColor(dir: WindSensorReading["direction"]): string {
  if (dir === "headwind") return "#22c55e";
  if (dir === "tailwind") return "#ef4444";
  return "#94a3b8";
}

function formatWind(ms: number | null): string {
  if (ms === null) return "—";
  return `${ms > 0 ? "+" : ""}${ms.toFixed(2)} m/s`;
}

/** Hintergrund-Kulisse (Alpen, Dolomiten, Schwarzwald, Polarlicht, Stadion, Stadt) */
function HillBackdrop({ backdrop }: { backdrop: SkiJumpingHillProfile["backdrop"] }) {
  switch (backdrop) {
    case "aurora":
      return (
        <g opacity="0.85">
          <path
            d="M 40 70 Q 200 15 370 55 T 720 35 L 720 115 Q 520 80 350 110 T 40 120 Z"
            fill="url(#auroraGrad)"
            opacity="0.45"
          />
          <path d="M 0 185 L 130 128 L 260 165 L 430 118 L 600 158 L 760 122 L 760 220 L 0 220 Z" fill="#0c1b2e" />
        </g>
      );
    case "alps-sharp":
      return (
        <g>
          <path
            d="M 0 190 L 90 95 L 165 142 L 245 72 L 330 135 L 445 68 L 535 128 L 635 80 L 760 155 L 760 230 L 0 230 Z"
            fill="#101d35"
          />
          <path d="M 245 72 L 222 104 L 246 95 L 268 106 Z" fill="#cbd5e1" opacity="0.22" />
          <path d="M 445 68 L 420 102 L 446 93 L 470 105 Z" fill="#cbd5e1" opacity="0.22" />
          <path d="M 635 80 L 615 106 L 636 98 L 656 108 Z" fill="#cbd5e1" opacity="0.2" />
        </g>
      );
    case "dolomites":
      return (
        <g>
          <path
            d="M 0 195 L 75 110 L 115 135 L 165 76 L 210 125 L 265 92 L 325 145 L 465 82 L 505 122 L 560 72 L 620 130 L 690 98 L 760 160 L 760 230 L 0 230 Z"
            fill="#161f38"
          />
          <path d="M 165 76 L 152 105 L 178 102 Z M 560 72 L 544 102 L 575 100 Z" fill="#fda4af" opacity="0.16" />
        </g>
      );
    case "forest":
      return (
        <g>
          <path d="M 0 195 Q 190 120 380 148 T 760 180 L 760 235 L 0 235 Z" fill="#0d1c29" />
          {/* Tannenwald-Silhouetten links & rechts */}
          {[35, 68, 102, 138, 174, 588, 622, 658, 692, 725].map((x, i) => {
            const y = 175 + (i % 3) * 14;
            return (
              <path
                key={x}
                d={`M ${x} ${y - 26} L ${x - 13} ${y} L ${x - 6} ${y} L ${x - 16} ${y + 18} L ${x + 16} ${y + 18} L ${x + 6} ${y} L ${x + 13} ${y} Z`}
                fill="#112a2e"
                opacity="0.9"
              />
            );
          })}
        </g>
      );
    case "city-night":
      return (
        <g>
          <path d="M 0 195 Q 190 145 380 160 T 760 190 L 760 235 L 0 235 Z" fill="#0e172c" />
          {/* Dezente Stadtlichter am Horizont */}
          {[55, 88, 118, 152, 188, 575, 608, 642, 678, 712].map((x, i) => (
            <circle
              key={x}
              cx={x}
              cy={175 + (i % 3) * 7}
              r="1.7"
              fill={i % 2 === 0 ? "#fde68a" : "#7dd3fc"}
              opacity="0.55"
            />
          ))}
        </g>
      );
    case "stadium":
      return (
        <g>
          <path d="M 0 190 Q 380 135 760 190 L 760 235 L 0 235 Z" fill="#0f1b30" />
          {/* Flutlichtmasten links & rechts */}
          <g stroke="#334155" strokeWidth="2.5">
            <line x1="92" y1="88" x2="92" y2="215" />
            <line x1="668" y1="88" x2="668" y2="215" />
          </g>
          <rect x="78" y="80" width="28" height="10" rx="2" fill="#e0f2fe" opacity="0.7" />
          <rect x="654" y="80" width="28" height="10" rx="2" fill="#e0f2fe" opacity="0.7" />
        </g>
      );
    default:
      return (
        <g>
          <path
            d="M 0 195 L 140 120 L 285 152 L 420 105 L 575 148 L 760 112 L 760 230 L 0 230 Z"
            fill="#101c33"
          />
        </g>
      );
  }
}

/** Markante Frontal-Architektur des jeweiligen Schanzenturms (Mitte x = 380, Tisch bei y = 152) */
function FrontalTower({ hill }: { hill: SkiJumpingHillProfile }) {
  const accent = hill.accentColor;

  switch (hill.towerStyle) {
    case "bergisel":
      // Ikonischer Zaha-Hadid-Sprungturm (Innsbruck): geschwungener schlanker Turm + asymmetrisches Panorama-Kopfstück
      return (
        <g>
          {/* Geschwungener Betonschaft */}
          <path d="M 366 150 L 368 62 Q 368 38 384 30 L 394 34 Q 391 58 392 150 Z" fill="#cbd5e1" opacity="0.92" />
          {/* Charakteristisches Zaha-Hadid-Kopfstück (Panorama-Café) */}
          <path
            d="M 342 36 Q 378 16 422 26 L 414 48 Q 378 42 350 48 Z"
            fill="#e2e8f0"
            stroke={accent}
            strokeWidth="1.4"
          />
          <path d="M 352 38 Q 380 26 414 32 L 410 42 Q 380 37 356 43 Z" fill="#0ea5e9" opacity="0.65" />
          {/* Anlaufspur frontal mittig */}
          <path d="M 374 48 L 386 48 L 392 152 L 368 152 Z" fill="#0b1324" stroke="#64748b" strokeWidth="1" />
        </g>
      );

    case "garmisch":
      // Große Olympiaschanze Garmisch: futuristischer freitragender Stahl-Ausleger
      return (
        <g>
          {/* Schlanke Stahl-Fachwerk-Träger links/rechts */}
          <path d="M 362 150 L 372 24 L 388 24 L 398 150 Z" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.5" />
          {/* Verglaste Seitenwände */}
          <path d="M 368 42 L 374 26 L 386 26 L 392 42 Z" fill={accent} opacity="0.45" />
          {/* Freitragende Spitze */}
          <path d="M 365 24 Q 380 12 395 24" fill="none" stroke="#e2e8f0" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M 374 34 L 386 34 L 392 152 L 368 152 Z" fill="#091122" stroke="#38bdf8" strokeWidth="1" />
        </g>
      );

    case "holmenkollen":
      // Oslo Holmenkollen: gigantischer geschwungener Stahlbogen über dem Anlauf
      return (
        <g>
          {/* Markanter weiß-silberner Holmenkollen-Bogen */}
          <path
            d="M 328 155 Q 340 42 380 22 Q 420 42 432 155"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M 340 155 Q 350 56 380 34 Q 410 56 420 155"
            fill="none"
            stroke={accent}
            strokeWidth="2"
            opacity="0.7"
          />
          {/* Zentraler Turm-Kopf & Spur */}
          <rect x="366" y="24" width="28" height="22" rx="4" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.2" />
          <path d="M 374 44 L 386 44 L 392 152 L 368 152 Z" fill="#091122" stroke="#94a3b8" strokeWidth="1" />
        </g>
      );

    case "snow-ruyi":
      // Zhangjiakou Snow Ruyi: ikonisches kreisförmiges Ruyi-Zepter-Ringdach
      return (
        <g>
          <ellipse cx="380" cy="36" rx="46" ry="15" fill="#1e293b" stroke="#fbbf24" strokeWidth="3" />
          <ellipse cx="380" cy="36" rx="30" ry="8" fill="#0b1324" stroke="#f59e0b" strokeWidth="1.2" />
          <path d="M 362 50 L 398 50 L 404 152 L 356 152 Z" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.2" opacity="0.9" />
          <path d="M 374 46 L 386 46 L 392 152 L 368 152 Z" fill="#091122" stroke="#fde68a" strokeWidth="1" />
        </g>
      );

    case "willingen":
      // Willingen Mühlenkopfschanze: hoher Stahlanlauf + berühmter gelb-blauer Adlerhorst-Turm
      return (
        <g>
          <rect x="362" y="26" width="36" height="32" rx="5" fill="#1d4ed8" stroke="#facc15" strokeWidth="2.2" />
          <rect x="368" y="34" width="24" height="10" rx="2" fill="#facc15" opacity="0.9" />
          <path d="M 366 58 L 394 58 L 398 152 L 362 152 Z" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
          <path d="M 374 58 L 386 58 L 392 152 L 368 152 Z" fill="#091122" stroke="#facc15" strokeWidth="1" />
        </g>
      );

    case "flying-planica":
    case "flying-vikersund":
      // Gigantische Skiflugschanze: sehr hoher imposanter Anlauf + breites Berg-Profil
      return (
        <g>
          <path d="M 352 152 L 366 20 L 394 20 L 408 152 Z" fill="#1e293b" stroke={accent} strokeWidth="1.6" />
          <rect x="360" y="16" width="40" height="16" rx="4" fill="#0f172a" stroke={accent} strokeWidth="1.6" />
          <text x="380" y="27" textAnchor="middle" fill={accent} fontSize="8" fontWeight="800" fontFamily="monospace">
            SKI FLYING
          </text>
          <path d="M 374 34 L 386 34 L 394 152 L 366 152 Z" fill="#070c18" stroke="#94a3b8" strokeWidth="1" />
        </g>
      );

    case "triple-lahti":
      // Lahti Salpausselkä: 3 berühmte Schanzentürme nebeneinander!
      return (
        <g>
          {/* Linke Mittelschanze */}
          <path d="M 272 158 L 280 74 L 292 74 L 298 158 Z" fill="#1e293b" stroke="#475569" strokeWidth="1.2" opacity="0.7" />
          {/* Rechte Normalschanze */}
          <path d="M 464 158 L 472 62 L 486 62 L 494 158 Z" fill="#1e293b" stroke="#475569" strokeWidth="1.2" opacity="0.75" />
          {/* Haupt-Großschanze zentral */}
          <rect x="364" y="26" width="32" height="22" rx="4" fill="#1e293b" stroke={accent} strokeWidth="1.5" />
          <path d="M 366 48 L 394 48 L 400 152 L 360 152 Z" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.2" />
          <path d="M 374 48 L 386 48 L 392 152 L 368 152 Z" fill="#091122" stroke={accent} strokeWidth="1" />
        </g>
      );

    case "twin-lillehammer":
    case "twin-falun":
    case "twin-lakeplacid":
    case "twin-predazzo":
      // Doppelschanzen-Anlagen (Normalschanze markant daneben sichtbar!)
      return (
        <g>
          {/* Begleit-Normalschanze rechts */}
          <path
            d="M 465 162 L 474 68 L 490 68 L 498 162 Z"
            fill="#1e293b"
            stroke={hill.towerStyle === "twin-falun" ? "#ef4444" : "#475569"}
            strokeWidth="1.3"
            opacity="0.72"
          />
          <rect
            x="470"
            y="58"
            width="24"
            height="12"
            rx="2"
            fill={hill.towerStyle === "twin-falun" ? "#991b1b" : "#334155"}
            opacity="0.85"
          />
          {/* Haupt-Schanzenturm */}
          <rect
            x="362"
            y="24"
            width="36"
            height="26"
            rx="4"
            fill={hill.towerStyle === "twin-falun" ? "#991b1b" : "#1e293b"}
            stroke={accent}
            strokeWidth="1.6"
          />
          <path d="M 366 50 L 394 50 L 398 152 L 362 152 Z" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.2" />
          <path d="M 374 50 L 386 50 L 392 152 L 368 152 Z" fill="#091122" stroke={accent} strokeWidth="1" />
        </g>
      );

    case "ruka":
      // Ruka: verglaster arktischer Turm
      return (
        <g>
          <rect x="360" y="24" width="40" height="28" rx="6" fill="#0f2933" stroke="#2dd4bf" strokeWidth="1.8" />
          <rect x="366" y="30" width="28" height="12" rx="2" fill="#2dd4bf" opacity="0.35" />
          <path d="M 366 52 L 394 52 L 398 152 L 362 152 Z" fill="#132535" stroke="#2dd4bf" strokeWidth="1.1" />
          <path d="M 374 52 L 386 52 L 392 152 L 368 152 Z" fill="#07111a" stroke="#5eead4" strokeWidth="1" />
        </g>
      );

    case "bischofshofen":
    case "titisee":
    case "zakopane":
      // Naturschanzen im Berghang (niedrigerer Turm, breiter Hang-Anlauf)
      return (
        <g>
          <path d="M 352 152 L 364 46 L 396 46 L 408 152 Z" fill="#1b283f" stroke="#64748b" strokeWidth="1.2" />
          <rect x="364" y="34" width="32" height="16" rx="3" fill="#0f172a" stroke={accent} strokeWidth="1.4" />
          <path d="M 374 50 L 386 50 L 392 152 L 368 152 Z" fill="#091122" stroke={accent} strokeWidth="1" />
        </g>
      );

    default:
      // Oberstdorf, Engelberg, Wisla, Sapporo, Normalschanzen
      return (
        <g>
          <rect x="362" y="26" width="36" height="24" rx="5" fill="#1e293b" stroke={accent} strokeWidth="1.5" />
          <rect x="368" y="32" width="24" height="9" rx="2" fill={accent} opacity="0.35" />
          <path d="M 366 50 L 394 50 L 398 152 L 362 152 Z" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.2" />
          <path d="M 374 50 L 386 50 L 392 152 L 368 152 Z" fill="#091122" stroke={accent} strokeWidth="1" />
        </g>
      );
  }
}

/**
 * FRONTALE Schanzen-Ansicht (Blick aus dem Auslauf den Hang hinauf zum Turm)
 * angepasst an die jeweilige echte Weltcup-/WM-/Olympia-Schanze mit den 5 Windmessern
 * direkt links & rechts entlang des Aufsprunghangs!
 */
export function HillWindVisualizer({ data, hill, isSimulating }: Props) {
  const jumper = data.currentJumper;
  const hillSize = hill.hillSize || data.hillSize || 134;
  const kPoint = hill.kPoint || data.kPoint || Math.round(hillSize * 0.89);
  const toBeat = jumper?.toBeatMeters ?? kPoint + 6;
  const avgWind = data.windAverageMs ?? 0;

  // Perspektivischer Hang: y = 152 (Tisch, halbbreite 24px) bis y = 392 (Auslauf, halbbreite 188px)
  const SLOPE_TOP_Y = 152;
  const SLOPE_BOT_Y = 392;
  const TOP_HALF_W = hill.isSkiFlying ? 28 : 22;
  const BOT_HALF_W = hill.isSkiFlying ? 205 : 178;

  const slopeAtFrac = (frac: number) => {
    const f = Math.max(0, Math.min(1, frac));
    const y = SLOPE_TOP_Y + f * (SLOPE_BOT_Y - SLOPE_TOP_Y);
    const halfW = TOP_HALF_W + Math.pow(f, 1.08) * (BOT_HALF_W - TOP_HALF_W);
    return { y, leftX: 380 - halfW, rightX: 380 + halfW, halfW };
  };

  const meterToSlope = (meters: number) => {
    const minM = hill.isSkiFlying ? 110 : Math.max(55, kPoint - 52);
    const maxM = hillSize + (hill.isSkiFlying ? 22 : 16);
    const frac = (meters - minM) / (maxM - minM);
    return slopeAtFrac(Math.max(0.08, Math.min(0.95, frac)));
  };

  const kLine = meterToSlope(kPoint);
  const hsLine = meterToSlope(hillSize);
  const tbLine = meterToSlope(toBeat);

  // Windkorridor (-2.5 bis +2.5 m/s)
  const clampWindPct = (v: number) => Math.max(2, Math.min(98, ((v + 2.5) / 5.0) * 100));
  const corridorLeft = clampWindPct(data.windCorridorMinMs);
  const corridorWidth = clampWindPct(data.windCorridorMaxMs) - corridorLeft;
  const needlePct = clampWindPct(avgWind);
  const inCorridor = avgWind >= data.windCorridorMinMs && avgWind <= data.windCorridorMaxMs;

  const isEstimatedSensors = data.windSensors.every((s) => s.isEstimated);

  // Positionierung der 5 Windmesser abwechselnd links & rechts am Hangrand auf Höhe ihres Sektors
  const sensorSides: Array<"left" | "right"> = ["left", "right", "left", "right", "left"];

  return (
    <div className="panel" style={{ position: "relative", overflow: "hidden" }}>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">
            🏔️ {hill.hillName}
            <span className="pill blue num">
              K{kPoint} / HS{hillSize}
            </span>
            {hill.isSkiFlying && <span className="pill purple">SKIFLIEGEN</span>}
          </h2>
          <div className="muted-text" style={{ fontSize: "0.78rem", marginTop: "0.18rem" }}>
            {hill.place} {hill.country ? `(${hill.country})` : ""} · Schanzenrekord{" "}
            <strong className="num" style={{ color: "#e2e8f0" }}>
              {hill.recordMeters.toFixed(1)} m
            </strong>{" "}
            ({hill.recordHolder}) · {data.roundHeader}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
          {isSimulating ? (
            <span className="pill purple">
              <span className="pulse-dot" /> 5-Sektor-Simulation aktiv
            </span>
          ) : isEstimatedSensors ? (
            <span
              className="pill muted"
              title="FIS veröffentlicht im öffentlichen Feed den gemittelten Windwert; Einzelsensoren werden aktiv, sobald FIS sie im Live-Stream liefert."
            >
              FIS-Mittelwert
            </span>
          ) : (
            <span className="pill green">Einzelsensoren live</span>
          )}
        </div>
      </div>

      {/* FRONTALE SVG-SCHANZE MIT 5 WINDMESSERN LINKS & RECHTS AM HANG */}
      <div
        style={{
          background: "linear-gradient(180deg, #060b18 0%, #0b152a 55%, #09101f 100%)",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          padding: "0.45rem",
        }}
      >
        <svg viewBox="0 0 760 420" width="100%" style={{ display: "block", height: "auto" }}>
          <defs>
            <linearGradient id="slopeGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e3a5f" stopOpacity="0.92" />
              <stop offset="55%" stopColor="#132542" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#0d1a30" stopOpacity="0.98" />
            </linearGradient>
            <linearGradient id="auroraGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.1" />
              <stop offset="50%" stopColor="#22c55e" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.15" />
            </linearGradient>
            <filter id="glowLaser" x="-20%" y="-80%" width="140%" height="260%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* 1. Individuelles Schanzen-Panorama */}
          <HillBackdrop backdrop={hill.backdrop} />

          {/* 2. Individueller Schanzenturm frontal (Bergisel, Garmisch, Holmenkollen, Planica, Snow Ruyi etc.) */}
          <FrontalTower hill={hill} />

          {/* Gate- & Ampel-Anzeige oben am Anlaufturm */}
          <g transform="translate(278, 52)">
            <rect x="-48" y="-14" width="96" height="26" rx="7" fill="#081020" stroke="#38bdf8" strokeWidth="1.2" />
            <circle
              cx="-34"
              cy="-1"
              r="5.5"
              fill={
                jumper?.light === "green"
                  ? "#22c55e"
                  : jumper?.light === "red"
                    ? "#ef4444"
                    : jumper?.light === "yellow"
                      ? "#facc15"
                      : "#64748b"
              }
            />
            <text x="6" y="3" textAnchor="middle" fill="#e0f2fe" fontSize="11" fontWeight="800" fontFamily="monospace">
              GATE {jumper?.gate ?? "—"}
            </text>
          </g>

          {/* 3. Perspektivischer Aufsprunghang (frontal von Tisch bis Auslauf) */}
          <polygon
            points={`${380 - TOP_HALF_W},${SLOPE_TOP_Y} ${380 + TOP_HALF_W},${SLOPE_TOP_Y} ${380 + BOT_HALF_W},${SLOPE_BOT_Y} ${380 - BOT_HALF_W},${SLOPE_BOT_Y}`}
            fill="url(#slopeGrad)"
            stroke="#3b557d"
            strokeWidth="2.2"
          />

          {/* Zentrale Flugkorridor-Leitlinien auf dem Hang */}
          <line x1="380" y1={SLOPE_TOP_Y} x2="380" y2={SLOPE_BOT_Y} stroke="#38bdf8" strokeOpacity="0.18" strokeDasharray="5 6" />
          <line
            x1={380 - TOP_HALF_W * 0.48}
            y1={SLOPE_TOP_Y}
            x2={380 - BOT_HALF_W * 0.48}
            y2={SLOPE_BOT_Y}
            stroke="#94a3b8"
            strokeOpacity="0.12"
          />
          <line
            x1={380 + TOP_HALF_W * 0.48}
            y1={SLOPE_TOP_Y}
            x2={380 + BOT_HALF_W * 0.48}
            y2={SLOPE_BOT_Y}
            stroke="#94a3b8"
            strokeOpacity="0.12"
          />

          {/* Windnetze links & rechts bei Schanzen mit Windnetz (z.B. Ruka, Titisee, Wisla, Planica) */}
          {hill.hasWindNets && (
            <g stroke="#38bdf8" strokeOpacity="0.3" strokeWidth="2" strokeDasharray="3 4">
              <line
                x1={380 - TOP_HALF_W - 8}
                y1={SLOPE_TOP_Y + 6}
                x2={380 - BOT_HALF_W - 14}
                y2={SLOPE_BOT_Y - 22}
              />
              <line
                x1={380 + TOP_HALF_W + 8}
                y1={SLOPE_TOP_Y + 6}
                x2={380 + BOT_HALF_W + 14}
                y2={SLOPE_BOT_Y - 22}
              />
            </g>
          )}

          {/* Schanzentisch-Kante */}
          <line
            x1={380 - TOP_HALF_W - 5}
            y1={SLOPE_TOP_Y}
            x2={380 + TOP_HALF_W + 5}
            y2={SLOPE_TOP_Y}
            stroke={hill.accentColor}
            strokeWidth="3.5"
            strokeLinecap="round"
          />

          {/* 4. Blaue K-Punkt-Querlinie */}
          <line
            x1={kLine.leftX}
            y1={kLine.y}
            x2={kLine.rightX}
            y2={kLine.y}
            stroke="#38bdf8"
            strokeWidth="2.5"
          />
          <rect x={kLine.rightX - 58} y={kLine.y - 16} width="54" height="14" rx="4" fill="#082f49" opacity="0.9" />
          <text
            x={kLine.rightX - 31}
            y={kLine.y - 6}
            textAnchor="middle"
            fill="#7dd3fc"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="monospace"
          >
            K {kPoint}m
          </text>

          {/* 5. Rote HS-Querlinie */}
          <line
            x1={hsLine.leftX}
            y1={hsLine.y}
            x2={hsLine.rightX}
            y2={hsLine.y}
            stroke="#f87171"
            strokeWidth="2.5"
          />
          <rect x={hsLine.leftX + 4} y={hsLine.y - 16} width="58" height="14" rx="4" fill="#450a0a" opacity="0.9" />
          <text
            x={hsLine.leftX + 33}
            y={hsLine.y - 6}
            textAnchor="middle"
            fill="#fca5a5"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="monospace"
          >
            HS {hillSize}m
          </text>

          {/* 6. Leuchtende grüne TO-BEAT-Laserlinie quer über die Schanze */}
          <g filter="url(#glowLaser)">
            <line
              x1={tbLine.leftX + 2}
              y1={tbLine.y}
              x2={tbLine.rightX - 2}
              y2={tbLine.y}
              stroke="#22c55e"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <rect
              x="325"
              y={tbLine.y - 23}
              width="110"
              height="19"
              rx="6"
              fill="#052e16"
              stroke="#22c55e"
              strokeWidth="1.4"
            />
            <text
              x="380"
              y={tbLine.y - 10}
              textAnchor="middle"
              fill="#86efac"
              fontSize="10.5"
              fontWeight="800"
              fontFamily="monospace"
            >
              TO BEAT {toBeat.toFixed(1)}m
            </text>
          </g>

          {/* Spezial-Architektur Wisla: Bogenbrücke / Straße unter dem Auslauf */}
          {hill.hasBridgeOutrun && (
            <g>
              <path
                d={`M ${380 - BOT_HALF_W - 10} ${SLOPE_BOT_Y + 12} Q 380 ${SLOPE_BOT_Y - 12} ${380 + BOT_HALF_W + 10} ${SLOPE_BOT_Y + 12}`}
                fill="none"
                stroke="#f43f5e"
                strokeWidth="3"
                opacity="0.75"
              />
              <text x="380" y={SLOPE_BOT_Y + 20} textAnchor="middle" fill="#fda4af" fontSize="8.5" fontWeight="700">
                MALINKA-BRÜCKE (AUSLAUF)
              </text>
            </g>
          )}

          {/* 7. Die 5 Windmesser-Stationen links & rechts direkt auf Höhe ihres Schanzen-Sektors */}
          {data.windSensors.map((sensor, idx) => {
            const side = sensorSides[idx % sensorSides.length];
            const frac = 0.08 + idx * 0.21;
            const sl = slopeAtFrac(frac);
            const color = sensorColor(sensor.direction);
            const mag = Math.min(1, Math.abs(sensor.speedMs) / 2.2);
            const barW = Math.max(8, Math.round(mag * 48));
            const arrowUp = sensor.speedMs >= 0;

            const boxX = side === "left" ? 18 : 576;
            const boxW = 166;
            const boxH = 44;
            const boxY = sl.y - boxH / 2;
            const anchorEdgeX = side === "left" ? boxX + boxW : boxX;
            const slopeEdgeX = side === "left" ? sl.leftX : sl.rightX;

            return (
              <g key={sensor.id}>
                {/* Messlinie von der Windmesser-Box direkt an den Hang-Abschnitt */}
                <line
                  x1={anchorEdgeX}
                  y1={sl.y}
                  x2={slopeEdgeX}
                  y2={sl.y}
                  stroke={color}
                  strokeOpacity="0.6"
                  strokeDasharray="4 4"
                  strokeWidth="1.5"
                />
                {/* Kleiner Wind-Messpunkt + Windpfeil direkt am Hangrand */}
                <circle cx={slopeEdgeX} cy={sl.y} r="4.5" fill={color} />

                {/* Wind-Vektorpfeil direkt im Hang-Flugkorridor */}
                <g transform={`translate(${side === "left" ? slopeEdgeX + 16 : slopeEdgeX - 16}, ${sl.y})`}>
                  <text
                    x="0"
                    y="4"
                    textAnchor="middle"
                    fill={color}
                    fontSize="14"
                    fontWeight="900"
                    opacity="0.9"
                  >
                    {sensor.direction === "calm" ? "•" : arrowUp ? "▲" : "▼"}
                  </text>
                </g>

                {/* Windmesser-Anzeigebox */}
                <g transform={`translate(${boxX}, ${boxY})`}>
                  <rect
                    width={boxW}
                    height={boxH}
                    rx="9"
                    fill="#0a1324"
                    stroke={color}
                    strokeOpacity="0.72"
                    strokeWidth="1.4"
                  />
                  {/* Label */}
                  <text x="10" y="15" fill="#94a3b8" fontSize="9.5" fontWeight="700">
                    W{sensor.id} · {sensor.label}
                  </text>
                  {/* Wert rechts oben */}
                  <text
                    x={boxW - 10}
                    y="16"
                    textAnchor="end"
                    fill="#f8fafc"
                    fontSize="12"
                    fontWeight="800"
                    fontFamily="monospace"
                  >
                    {sensor.speedMs > 0 ? "+" : ""}
                    {sensor.speedMs.toFixed(2)} m/s
                  </text>

                  {/* Stärke-Balken + Richtung */}
                  <rect x="10" y="25" width="76" height="8" rx="4" fill="#162238" />
                  <rect x="10" y="25" width={barW * 1.5} height="8" rx="4" fill={color} />
                  <text
                    x={boxW - 10}
                    y="33"
                    textAnchor="end"
                    fill={color}
                    fontSize="9"
                    fontWeight="800"
                  >
                    {sensor.direction === "headwind"
                      ? "↑ AUFWIND"
                      : sensor.direction === "tailwind"
                        ? "↓ RÜCKENWIND"
                        : "• WINDSTILL"}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Windkorridor-Balken + Wind-Trend der letzten Sprünge */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.1fr) minmax(0, 1fr)",
          gap: "0.75rem",
          marginTop: "0.75rem",
        }}
      >
        <div className="kpi-box">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="kpi-label">Windkorridor (Jury-Fenster)</span>
            <span className={`pill ${inCorridor ? "green" : "red"} num`}>
              {formatWind(data.windAverageMs)} {inCorridor ? "OK" : "AUSSERHALB"}
            </span>
          </div>
          <div
            style={{
              position: "relative",
              height: "14px",
              background: "#070b14",
              borderRadius: "999px",
              border: "1px solid var(--border)",
              marginTop: "0.55rem",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                position: "absolute",
                left: `${corridorLeft}%`,
                width: `${corridorWidth}%`,
                top: 0,
                bottom: 0,
                background: "rgba(34, 197, 94, 0.25)",
                borderLeft: "1px solid #22c55e",
                borderRight: "1px solid #22c55e",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: 0,
                bottom: 0,
                width: "1px",
                background: "#64748b",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `calc(${needlePct}% - 4px)`,
                top: "1px",
                width: "8px",
                height: "10px",
                borderRadius: "999px",
                background: inCorridor ? "#38bdf8" : "#ef4444",
                boxShadow: "0 0 8px currentColor",
                transition: "left 0.35s ease",
              }}
            />
          </div>
          <div
            className="num muted-text"
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "0.7rem",
              marginTop: "0.3rem",
            }}
          >
            <span>-2.5 (Rückenwind)</span>
            <span>0.0</span>
            <span>+2.5 (Aufwind)</span>
          </div>
        </div>

        <div className="kpi-box">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="kpi-label">Wind-Verlauf (letzte Sprünge)</span>
            <span className="muted-text" style={{ fontSize: "0.7rem" }}>
              Grün = Aufwind · Rot = Rückenwind
            </span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: "4px",
              height: "42px",
              marginTop: "0.35rem",
            }}
          >
            {data.windHistory
              .slice(0, 10)
              .reverse()
              .map((pt, idx) => {
                const h = Math.max(6, Math.min(38, Math.round((Math.abs(pt.windMs) / 2.0) * 36)));
                const col = pt.windMs > 0.1 ? "#22c55e" : pt.windMs < -0.1 ? "#ef4444" : "#64748b";
                return (
                  <div
                    key={`${pt.bib}-${idx}`}
                    title={`${pt.name} (${pt.nation}): ${formatWind(pt.windMs)} (${pt.windComp > 0 ? "+" : ""}${pt.windComp} Pkt)`}
                    style={{
                      flex: 1,
                      height: `${h}px`,
                      background: col,
                      borderRadius: "3px 3px 0 0",
                      opacity: 0.85,
                    }}
                  />
                );
              })}
            {data.windHistory.length === 0 && (
              <span className="muted-text" style={{ fontSize: "0.76rem" }}>
                Noch keine Sprung-Winddaten in diesem Durchgang.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
