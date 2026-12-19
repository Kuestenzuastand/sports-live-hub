import { useMemo } from "react";
import type { SkiJumpingHillProfile } from "../../../shared/hills";
import type { SkiJumpingLivePayload, WindSensorReading } from "../../../shared/ski-jumping";
import {
  estimateRoundSlopeProfile,
  type FlightReconstructionSnapshot,
} from "../../../shared/wind-reconstruction";
import { IconMountain, IconWind } from "../../components/Icons";
import { hillMeterValue } from "./analytics";
import type { BerkutschiStreamStatus } from "./useBerkutschiLiveStream";

interface Props {
  data: SkiJumpingLivePayload;
  hill: SkiJumpingHillProfile;
  flightReconstruction?: FlightReconstructionSnapshot | null;
  streamStatus?: BerkutschiStreamStatus;
  streamPackets?: number;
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

/** Berg- & Himmelskulisse passend zur jeweiligen Schanze */
function HillSkyAndMountains({ hill }: { hill: SkiJumpingHillProfile }) {
  return (
    <g>
      {/* Winter-Abendhimmel */}
      <rect width="780" height="450" fill="url(#winterSky)" />

      {/* Polarlicht bei Ruka */}
      {hill.backdrop === "aurora" && (
        <path
          d="M 30 68 Q 210 10 390 54 T 750 28 L 750 110 Q 530 72 360 108 T 30 116 Z"
          fill="url(#auroraGrad)"
          opacity="0.5"
        />
      )}

      {/* Gebirgs-Silhouette je nach Region */}
      {hill.backdrop === "alps-sharp" || hill.backdrop === "dolomites" ? (
        <g>
          <path
            d="M 0 210 L 72 108 L 138 148 L 218 76 L 302 138 L 392 86 L 478 134 L 566 68 L 652 128 L 725 94 L 780 155 L 780 265 L 0 265 Z"
            fill="#14233d"
          />
          {/* Schneegipfel-Schimmer */}
          <path
            d="M 218 76 L 195 112 L 222 100 L 244 114 Z M 566 68 L 542 104 L 568 94 L 592 108 Z M 72 108 L 55 134 L 74 126 L 92 138 Z"
            fill={hill.backdrop === "dolomites" ? "#fecdd3" : "#e2e8f0"}
            opacity="0.26"
          />
        </g>
      ) : hill.backdrop === "forest" ? (
        <g>
          <path d="M 0 220 Q 170 128 390 152 T 780 200 L 780 270 L 0 270 Z" fill="#102232" />
          {/* Verschneite Tannen links & rechts am Berghang */}
          {[42, 74, 108, 144, 182, 598, 636, 672, 706, 740].map((x, i) => {
            const y = 186 + (i % 3) * 16;
            return (
              <g key={x} opacity="0.9">
                <path
                  d={`M ${x} ${y - 26} L ${x - 13} ${y} L ${x - 6} ${y} L ${x - 16} ${y + 18} L ${x + 16} ${y + 18} L ${x + 6} ${y} L ${x + 13} ${y} Z`}
                  fill="#0e292b"
                />
                <path
                  d={`M ${x} ${y - 26} L ${x - 7} ${y - 12} L ${x + 7} ${y - 12} Z`}
                  fill="#cbd5e1"
                  opacity="0.4"
                />
              </g>
            );
          })}
        </g>
      ) : (
        <path
          d="M 0 215 L 130 138 L 265 162 L 395 118 L 540 155 L 680 124 L 780 175 L 780 265 L 0 265 Z"
          fill="#14243e"
        />
      )}

      {/* Stadtlichter im Hintergrund (Oslo / Sapporo) */}
      {hill.backdrop === "city-night" &&
        [52, 86, 122, 160, 198, 588, 624, 660, 698, 734].map((x, i) => (
          <circle
            key={x}
            cx={x}
            cy={188 + (i % 3) * 7}
            r="1.8"
            fill={i % 2 === 0 ? "#fde68a" : "#7dd3fc"}
            opacity="0.65"
          />
        ))}

      {/* Flutlichtmasten links & rechts, die den Schneehang beleuchten */}
      <g>
        <line x1="214" y1="96" x2="226" y2="215" stroke="#475569" strokeWidth="2.4" />
        <rect x="202" y="88" width="24" height="9" rx="2" fill="#f8fafc" opacity="0.9" />
        <polygon points="214,97 295,280 420,280" fill="url(#floodGlow)" opacity="0.16" />

        <line x1="566" y1="96" x2="554" y2="215" stroke="#475569" strokeWidth="2.4" />
        <rect x="554" y="88" width="24" height="9" rx="2" fill="#f8fafc" opacity="0.9" />
        <polygon points="566,97 485,280 360,280" fill="url(#floodGlow)" opacity="0.16" />
      </g>
    </g>
  );
}

/**
 * Charakteristische Turm- & Anlauf-Architektur in leicht erhöhter Frontal-Perspektive
 * (Mitte x = 390, Schanzentisch bei y = 166)
 */
function SkiJumpTowerArchitecture({ hill }: { hill: SkiJumpingHillProfile }) {
  const accent = hill.accentColor;

  // Gemeinsame steile 3D-Anlaufspur (Eisspur + blaue/weiße Seitenbanden + beleuchtete Stufen)
  const inrunTrack = (topY: number) => (
    <g>
      {/* Seitenbanden des Anlaufs */}
      <polygon
        points={`381,${topY} 399,${topY} 410,166 370,166`}
        fill="#e2e8f0"
        stroke="#475569"
        strokeWidth="1.2"
      />
      {/* Schneefläche im Anlauf */}
      <polygon points={`384,${topY} 396,${topY} 405,166 375,166`} fill="#f8fafc" />
      {/* Zwei dunkle Eisspuren (Schienen) */}
      <line x1="388" y1={topY + 2} x2="386" y2="166" stroke="#38bdf8" strokeWidth="1.3" opacity="0.85" />
      <line x1="392" y1={topY + 2} x2="394" y2="166" stroke="#38bdf8" strokeWidth="1.3" opacity="0.85" />
      {/* Gate-Stufen / Treppen-Balken entlang des Anlaufs */}
      {Array.from({ length: 6 }, (_, i) => {
        const y = topY + 12 + i * ((154 - topY) / 6);
        const hw = 7 + i * 1.4;
        return (
          <line
            key={i}
            x1={390 - hw}
            y1={y}
            x2={390 + hw}
            y2={y}
            stroke="#94a3b8"
            strokeWidth="0.9"
            opacity="0.55"
          />
        );
      })}
    </g>
  );

  // Begleit-Schanzen bei Doppel-/Dreifach-Anlagen
  const secondaryHills = () => {
    if (hill.towerStyle === "triple-lahti") {
      return (
        <g opacity="0.72">
          <path d="M 272 185 L 284 78 L 298 78 L 308 185 Z" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
          <path d="M 480 185 L 492 66 L 508 66 L 518 185 Z" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
        </g>
      );
    }
    if (
      hill.towerStyle === "twin-lillehammer" ||
      hill.towerStyle === "twin-falun" ||
      hill.towerStyle === "twin-lakeplacid" ||
      hill.towerStyle === "twin-predazzo"
    ) {
      const col = hill.towerStyle === "twin-falun" ? "#b91c1c" : "#334155";
      return (
        <g opacity="0.8">
          <path d="M 488 188 L 498 76 L 516 76 L 526 188 Z" fill="#1e293b" stroke={col} strokeWidth="1.4" />
          <rect x="494" y="64" width="26" height="13" rx="2.5" fill={col} stroke="#cbd5e1" strokeWidth="0.9" />
          <polygon points="503,78 511,78 518,188 496,188" fill="#cbd5e1" opacity="0.5" />
        </g>
      );
    }
    return null;
  };

  return (
    <g>
      {secondaryHills()}

      {/* Individuelle Schanzenturm-Architektur */}
      {hill.towerStyle === "bergisel" ? (
        // INNSBRUCK BERGISEL: Unverwechselbarer geschwungener Zaha-Hadid-Turm + warm beleuchtetes Panorama-Café
        <g>
          {/* Geschwungener Betonschaft */}
          <path
            d="M 365 166 L 370 58 Q 373 36 390 26 L 406 32 Q 403 58 414 166 Z"
            fill="url(#concreteGrad)"
            stroke="#94a3b8"
            strokeWidth="1.3"
          />
          {/* Auskragendes Zaha-Hadid Panorama-Kopfstück */}
          <path
            d="M 342 38 Q 388 12 440 24 L 432 52 Q 388 44 348 52 Z"
            fill="#e2e8f0"
            stroke="#38bdf8"
            strokeWidth="1.4"
          />
          {/* Warm-blau leuchtende Panorama-Glasfront */}
          <path
            d="M 352 40 Q 389 24 430 31 L 426 44 Q 389 38 356 46 Z"
            fill="url(#bergiselGlass)"
          />
          {inrunTrack(50)}
        </g>
      ) : hill.towerStyle === "garmisch" ? (
        // GARMISCH-PARTENKIRCHEN: Freitragender, beleuchteter Stahl-Ausleger (Olympiaschanze)
        <g>
          <path
            d="M 360 166 L 374 20 Q 390 12 406 20 L 420 166 Z"
            fill="#1e293b"
            stroke="#93c5fd"
            strokeWidth="1.8"
          />
          {/* Leuchtende transparente Verkleidung links/rechts */}
          <polygon points="365,160 377,26 382,26 373,160" fill="#60a5fa" opacity="0.32" />
          <polygon points="415,160 403,26 398,26 407,160" fill="#60a5fa" opacity="0.32" />
          <path d="M 372 22 Q 390 10 408 22" fill="none" stroke="#f8fafc" strokeWidth="3.5" strokeLinecap="round" />
          {inrunTrack(30)}
        </g>
      ) : hill.towerStyle === "holmenkollen" ? (
        // OSLO HOLMENKOLLEN: Gigantischer schwebender weißer Stahlbogen
        <g>
          <path
            d="M 326 172 Q 338 42 390 18 Q 442 42 454 172"
            fill="none"
            stroke="#f1f5f9"
            strokeWidth="8.5"
            strokeLinecap="round"
          />
          <path
            d="M 338 172 Q 348 56 390 32 Q 432 56 442 172"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="2.2"
            opacity="0.7"
          />
          <rect x="372" y="22" width="36" height="22" rx="4" fill="#1e293b" stroke="#f1f5f9" strokeWidth="1.4" />
          {inrunTrack(42)}
        </g>
      ) : hill.towerStyle === "snow-ruyi" ? (
        // ZHANGJIAKOU SNOW RUYI: Weltberühmtes goldenes Ring-Dach
        <g>
          <ellipse cx="390" cy="34" rx="54" ry="16" fill="#1e293b" stroke="#fbbf24" strokeWidth="3.4" />
          <ellipse cx="390" cy="34" rx="36" ry="9" fill="#0f172a" stroke="#f59e0b" strokeWidth="1.4" />
          <path d="M 366 48 L 414 48 L 420 166 L 360 166 Z" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.2" />
          {inrunTrack(46)}
        </g>
      ) : hill.towerStyle === "willingen" ? (
        // WILLINGEN MÜHLENKOPF: Gelb-blauer Adlerhorst-Turm
        <g>
          <path d="M 364 166 L 372 56 L 408 56 L 416 166 Z" fill="#1e293b" stroke="#64748b" strokeWidth="1.4" />
          <rect x="366" y="22" width="48" height="36" rx="6" fill="#1d4ed8" stroke="#facc15" strokeWidth="2.4" />
          <rect x="373" y="31" width="34" height="12" rx="2.5" fill="#fef08a" opacity="0.9" />
          {inrunTrack(56)}
        </g>
      ) : hill.towerStyle === "flying-planica" || hill.towerStyle === "flying-vikersund" ? (
        // SKIFLUGSCHANZEN (PLANICA / VIKERSUND): Mächtiger Berg-Anlauf + Skiflug-Krone
        <g>
          <path d="M 352 166 L 368 20 L 412 20 L 428 166 Z" fill="#1e293b" stroke={accent} strokeWidth="1.8" />
          <rect x="362" y="14" width="56" height="18" rx="4" fill="#0b1324" stroke={accent} strokeWidth="1.8" />
          <text x="390" y="26" textAnchor="middle" fill="#f8fafc" fontSize="8.5" fontWeight="800" fontFamily="monospace">
            HS {hill.hillSize}
          </text>
          {inrunTrack(34)}
        </g>
      ) : (
        // Oberstdorf, Bischofshofen, Engelberg, Wisla, Titisee, Zakopane, Ruka, Sapporo, Falun etc.
        <g>
          <path
            d="M 362 166 L 370 46 L 410 46 L 418 166 Z"
            fill="#1e293b"
            stroke="#64748b"
            strokeWidth="1.3"
          />
          <rect
            x="366"
            y="24"
            width="48"
            height="24"
            rx="5"
            fill={hill.towerStyle === "twin-falun" ? "#991b1b" : "#0f172a"}
            stroke={accent}
            strokeWidth="1.8"
          />
          <rect x="373" y="30" width="34" height="10" rx="2" fill={accent} opacity="0.45" />
          {inrunTrack(48)}
        </g>
      )}

      {/* MASSIVER SCHANZENTISCH + DUNKELABGESETZTER VORBAU (unverwechselbare Sprungschanzen-Kante!) */}
      <polygon
        points="366,166 414,166 420,174 360,174"
        fill="#f8fafc"
        stroke={accent}
        strokeWidth="1.8"
      />
      {/* Dunkler Schatten / Stützwand direkt unter dem Schanzentisch (erzeugt echte 3D-Höhe!) */}
      <polygon
        points="360,174 420,174 428,196 352,196"
        fill="url(#vorbauGrad)"
        stroke="#334155"
        strokeWidth="1"
      />
      <text
        x="390"
        y="188"
        textAnchor="middle"
        fill="#cbd5e1"
        fontSize="8.5"
        fontWeight="800"
        fontFamily="monospace"
        letterSpacing="1"
      >
        SCHANZENTISCH
      </text>
    </g>
  );
}

/**
 * REALISTISCHE FRONTAL-SCHANZENANSICHT (Broadcast-Perspektive aus dem Auslauf den Schneehang hinauf)
 * mit geschwungener verschneiter Aufsprung-Schüssel, Tannenreisig-Weitenmarkierungen,
 * Sprungrichterturm, charakteristischem Schanzenturm und 5 Windmessern links & rechts.
 */
export function HillWindVisualizer({
  data,
  hill,
  flightReconstruction = null,
  streamStatus = "idle",
  streamPackets = 0,
}: Props) {
  const jumper = data.currentJumper;
  const hillSize = hill.hillSize || data.hillSize || 134;
  const kPoint = hill.kPoint || data.kPoint || Math.round(hillSize * 0.89);
  const toBeatM = jumper?.toBeatMeters ?? null;
  const jumpedM = jumper?.lastDistM ?? null;
  const deltaVsToBeat =
    jumpedM !== null && toBeatM !== null ? Number((jumpedM - toBeatM).toFixed(1)) : null;
  const avgWind = data.windAverageMs ?? 0;

  const hasLiveZones = Boolean(flightReconstruction?.hasLiveZoneReconstruction);
  const roundSlopeProfile = useMemo(
    () => estimateRoundSlopeProfile(data.standings, data.windHistory, kPoint, hillSize),
    [data.standings, data.windHistory, kPoint, hillSize],
  );

  // Geschwungene Aufsprung-Schüssel: startet unter dem Vorbau (y = 196, halbbreite 38px)
  // und öffnet sich parabolisch-bauchig bis in den breiten Stadion-Auslauf (y = 414, halbbreite 222px)
  const TOP_Y = 196;
  const BOT_Y = 414;
  const TOP_HW = hill.isSkiFlying ? 44 : 38;
  const BOT_HW = hill.isSkiFlying ? 236 : 210;

  const slopeAtFrac = (frac: number) => {
    const f = Math.max(0, Math.min(1, frac));
    const y = TOP_Y + f * (BOT_Y - TOP_Y);
    // S-förmige realistische Hangbreite (oben schmaler Flugkorridor, ab K-Punkt bauchig in den Auslauf öffnend)
    const curve = Math.pow(f, 1.32);
    const halfW = TOP_HW + curve * (BOT_HW - TOP_HW);
    return { y, leftX: 390 - halfW, rightX: 390 + halfW, halfW };
  };

  // Geschwungener Hangpfad aus 24 Stützpunkten für weiche, realistische Schneehang-Kurve (keine Kegelbahn!)
  const slopePolygonPoints = (() => {
    const leftPts: string[] = [];
    const rightPts: string[] = [];
    for (let i = 0; i <= 24; i++) {
      const s = slopeAtFrac(i / 24);
      leftPts.push(`${s.leftX.toFixed(1)},${s.y.toFixed(1)}`);
      rightPts.unshift(`${s.rightX.toFixed(1)},${s.y.toFixed(1)}`);
    }
    return [...leftPts, ...rightPts].join(" ");
  })();

  const meterToSlope = (meters: number) => {
    const minM = hill.isSkiFlying ? 115 : Math.max(55, kPoint - 52);
    const maxM = hillSize + (hill.isSkiFlying ? 24 : 18);
    const frac = (meters - minM) / (maxM - minM);
    return slopeAtFrac(Math.max(0.08, Math.min(0.92, frac)));
  };

  const kLine = meterToSlope(kPoint);
  const hsLine = meterToSlope(hillSize);
  const tbLine = toBeatM !== null ? meterToSlope(toBeatM) : null;
  const jumpedLine = jumpedM !== null ? meterToSlope(jumpedM) : null;
  const linesAreClose = Boolean(tbLine && jumpedLine && Math.abs(jumpedLine.y - tbLine.y) < 26);

  // Dezente 10m-Schneelinien + Tannenreisig-Balken entlang der Hangränder
  const distanceTicks = (() => {
    const step = hill.isSkiFlying ? 20 : 10;
    const start = Math.ceil((hill.isSkiFlying ? 140 : kPoint - 30) / step) * step;
    const end = hillSize + step;
    const list: number[] = [];
    for (let m = start; m <= end; m += step) {
      if (Math.abs(m - kPoint) > 3 && Math.abs(m - hillSize) > 3) {
        list.push(m);
      }
    }
    return list;
  })();

  // Windkorridor (-2.5 bis +2.5 m/s)
  const clampWindPct = (v: number) => Math.max(2, Math.min(98, ((v + 2.5) / 5.0) * 100));
  const corridorLeft = clampWindPct(data.windCorridorMinMs);
  const corridorWidth = clampWindPct(data.windCorridorMaxMs) - corridorLeft;
  const needlePct = clampWindPct(avgWind);
  const inCorridor = avgWind >= data.windCorridorMinMs && avgWind <= data.windCorridorMaxMs;

  const isEstimatedSensors = data.windSensors.every((s) => s.isEstimated);
  const meterVal = hillMeterValue(hillSize);
  const windMs = data.windAverageMs ?? 0;
  const windDir: WindSensorReading["direction"] =
    windMs > 0.12 ? "headwind" : windMs < -0.12 ? "tailwind" : "calm";
  const windColor = sensorColor(windDir);
  const windCompPts = data.currentJumper?.windComp ?? null;
  const windCompMeters =
    windCompPts !== null ? Number((windCompPts / meterVal).toFixed(1)) : null;
  const judgeScores = data.currentJumper?.judgeScores ?? [];

  return (
    <div className="panel" style={{ position: "relative", overflow: "hidden" }}>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">
            <IconMountain size={16} />
            {hill.hillName}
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
          {hasLiveZones && flightReconstruction ? (
            <span
              className="pill green num"
              title="In-Flight rekonstruierte Hang-Zonen aus laufendem Wind-Durchschnitt (inverses gleitendes Mittel)"
            >
              <span className="pulse-dot" /> {flightReconstruction.zones.length} Zonen Live ·{" "}
              {flightReconstruction.inFlightTickCount} Ticks
              {flightReconstruction.avgTickIntervalSec !== null
                ? ` (Δt ${flightReconstruction.avgTickIntervalSec.toFixed(2)}s)`
                : ""}
            </span>
          ) : data.isLiveActive ? (
            <>
              <span
                className="pill live"
                title="Offizielles FIS-Live-Windmittel"
              >
                <span className="pulse-dot" /> {isEstimatedSensors ? "FIS-Windmittel · Live" : "Live-Winddaten"}
              </span>
              {streamStatus === "connected" && (
                <span
                  className="pill blue num"
                  title="Echtzeit-WebSocket aktiv – rekonstruiert Hang-Zonen automatisch, sobald >= 3 In-Flight-Windticks pro Sprung eintreffen"
                >
                  WS Live{streamPackets > 0 ? ` · ${streamPackets}` : ""}
                </span>
              )}
            </>
          ) : isEstimatedSensors ? (
            <span
              className="pill muted"
              title="Offizielles FIS-Windmittel des letzten Sprungs"
            >
              FIS-Windmittel
            </span>
          ) : (
            <span className="pill green">Einzelsensoren</span>
          )}
        </div>
      </div>

      {/* REALISTISCHE VERSCHNEITE FRONTAL-SCHANZE MIT 5 WINDMESSERN */}
      <div
        style={{
          border: "1px solid var(--border)",
          borderRadius: "12px",
          overflow: "hidden",
        }}
      >
        <svg viewBox="0 0 780 450" width="100%" style={{ display: "block", height: "auto" }}>
          <defs>
            <linearGradient id="winterSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#081021" />
              <stop offset="48%" stopColor="#122341" />
              <stop offset="100%" stopColor="#0c172b" />
            </linearGradient>
            <linearGradient id="snowSlope" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8fb0d3" />
              <stop offset="22%" stopColor="#cfe3f6" />
              <stop offset="68%" stopColor="#e8f3fd" />
              <stop offset="100%" stopColor="#d7e8f8" />
            </linearGradient>
            <linearGradient id="sideBankL" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0d1b31" />
              <stop offset="100%" stopColor="#264066" />
            </linearGradient>
            <linearGradient id="sideBankR" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#264066" />
              <stop offset="100%" stopColor="#0d1b31" />
            </linearGradient>
            <linearGradient id="concreteGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#94a3b8" />
              <stop offset="50%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>
            <linearGradient id="bergiselGlass" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.85" />
              <stop offset="55%" stopColor="#fef08a" stopOpacity="0.75" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.85" />
            </linearGradient>
            <linearGradient id="vorbauGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e293b" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
            <linearGradient id="auroraGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.08" />
              <stop offset="50%" stopColor="#22c55e" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.15" />
            </linearGradient>
            <linearGradient id="floodGlow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#e0f2fe" stopOpacity="0" />
            </linearGradient>
            <filter id="glowLaser" x="-20%" y="-80%" width="140%" height="260%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* 1. Winterhimmel, Gebirge & Flutlicht */}
          <HillSkyAndMountains hill={hill} />

          {/* 2. Geschwungene seitliche Tal- & Stadion-Böschungen (rahmt die Schneeschüssel ein) */}
          <path
            d={`M 0 235 Q 190 200 ${390 - TOP_HW} ${TOP_Y} L ${390 - BOT_HW} ${BOT_Y} L 0 450 Z`}
            fill="url(#sideBankL)"
          />
          <path
            d={`M 780 235 Q 590 200 ${390 + TOP_HW} ${TOP_Y} L ${390 + BOT_HW} ${BOT_Y} L 780 450 Z`}
            fill="url(#sideBankR)"
          />

          {/* Sprungrichterturm (Judges' Tower) am rechten Hangrand – unverwechselbares Skisprung-Merkmal! */}
          <g transform="translate(476, 178)">
            <rect x="4" y="18" width="22" height="36" fill="#1e293b" stroke="#64748b" strokeWidth="1" />
            <rect x="0" y="0" width="32" height="20" rx="3" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.2" />
            <rect x="3" y="4" width="26" height="9" rx="1.5" fill="#fef08a" opacity="0.72" />
            <text x="16" y="46" textAnchor="middle" fill="#94a3b8" fontSize="6.5" fontWeight="700">
              JURY
            </text>
          </g>

          {/* 3. Individueller Schanzenturm + steiler 3D-Anlauf + Schanzentisch + Vorbau */}
          <SkiJumpTowerArchitecture hill={hill} />

          {/* Gate- & Ampel-Schild oben neben dem Anlauf */}
          <g transform="translate(274, 52)">
            <rect x="-48" y="-14" width="96" height="26" rx="7" fill="#081020" stroke="#38bdf8" strokeWidth="1.3" />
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

          {/* 4. DER WEISSE, GESCHWUNGENE SCHNEEHANG (AUFSPRUNG-SCHÜSSEL) */}
          <polygon points={slopePolygonPoints} fill="url(#snowSlope)" stroke="#64748b" strokeWidth="1.8" />

          {/* Präparierte Schneespuren (Pistenraupen-Optik) */}
          {[-0.6, -0.3, 0, 0.3, 0.6].map((offset) => (
            <line
              key={offset}
              x1={390 + TOP_HW * offset}
              y1={TOP_Y}
              x2={390 + BOT_HW * offset}
              y2={BOT_Y}
              stroke="#93b4d8"
              strokeOpacity="0.32"
              strokeWidth="1"
            />
          ))}

          {/* Windschutznetze links/rechts entlang des Schneehangs (wenn Schanze Windnetze hat) */}
          {hill.hasWindNets && (
            <g stroke="#38bdf8" strokeOpacity="0.4" strokeWidth="2" strokeDasharray="3 4">
              <path
                d={`M ${390 - TOP_HW - 7} ${TOP_Y + 6} Q ${390 - TOP_HW - 58} ${(TOP_Y + BOT_Y) * 0.52} ${390 - BOT_HW - 10} ${BOT_Y - 12}`}
                fill="none"
              />
              <path
                d={`M ${390 + TOP_HW + 7} ${TOP_Y + 6} Q ${390 + TOP_HW + 58} ${(TOP_Y + BOT_Y) * 0.52} ${390 + BOT_HW + 10} ${BOT_Y - 12}`}
                fill="none"
              />
            </g>
          )}

          {/* 5. 10m-Weitenlinien + echte Tannenreisig-Randmarkierungen im Schnee */}
          {distanceTicks.map((m) => {
            const pt = meterToSlope(m);
            const isPastK = m > kPoint;
            const boughColor = isPastK ? "#dc2626" : "#2563eb";
            return (
              <g key={m}>
                <line
                  x1={pt.leftX + 3}
                  y1={pt.y}
                  x2={pt.rightX - 3}
                  y2={pt.y}
                  stroke="#64748b"
                  strokeOpacity="0.28"
                  strokeDasharray="4 5"
                  strokeWidth="1"
                />
                {/* Tannenreisig-Balken links & rechts im Schnee */}
                <line x1={pt.leftX + 2} y1={pt.y} x2={pt.leftX + 14} y2={pt.y} stroke={boughColor} strokeWidth="2.4" opacity="0.72" />
                <line x1={pt.rightX - 14} y1={pt.y} x2={pt.rightX - 2} y2={pt.y} stroke={boughColor} strokeWidth="2.4" opacity="0.72" />
                <text
                  x={pt.leftX + 18}
                  y={pt.y + 3}
                  fill="#334155"
                  fontSize="8"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  {m}
                </text>
              </g>
            );
          })}

          {/* 6. Offizielle BLAUE K-Punkt-Linie auf dem Schnee */}
          <line x1={kLine.leftX + 1} y1={kLine.y} x2={kLine.rightX - 1} y2={kLine.y} stroke="#1d4ed8" strokeWidth="3.2" />
          <rect x={kLine.rightX - 58} y={kLine.y - 16} width="54" height="14" rx="4" fill="#1e3a8a" />
          <text
            x={kLine.rightX - 31}
            y={kLine.y - 6}
            textAnchor="middle"
            fill="#e0f2fe"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="monospace"
          >
            K {kPoint}m
          </text>

          {/* 7. Offizielle ROTE HS-Linie auf dem Schnee */}
          <line x1={hsLine.leftX + 1} y1={hsLine.y} x2={hsLine.rightX - 1} y2={hsLine.y} stroke="#dc2626" strokeWidth="3.2" />
          <rect x={hsLine.leftX + 4} y={hsLine.y - 16} width="58" height="14" rx="4" fill="#991b1b" />
          <text
            x={hsLine.leftX + 33}
            y={hsLine.y - 6}
            textAnchor="middle"
            fill="#fee2e2"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="monospace"
          >
            HS {hillSize}m
          </text>

          {/* 8a. GESTRICHELTE GRÜNE TO-BEAT-ZIEL-LINIE (nur wenn offizieller To-Beat-Wert vorliegt) */}
          {tbLine && toBeatM !== null && (
            <g filter="url(#glowLaser)">
              <line
                x1={tbLine.leftX + 2}
                y1={tbLine.y}
                x2={tbLine.rightX - 2}
                y2={tbLine.y}
                stroke="#16a34a"
                strokeWidth="3.4"
                strokeDasharray="9 5"
                strokeLinecap="round"
              />
              {(() => {
                const badgeW = 122;
                const badgeCx = jumpedLine ? 320 : 390;
                const badgeY =
                  linesAreClose && jumpedLine && tbLine.y > jumpedLine.y
                    ? tbLine.y + 6
                    : tbLine.y - 24;
                return (
                  <g>
                    <rect
                      x={badgeCx - badgeW / 2}
                      y={badgeY}
                      width={badgeW}
                      height="19"
                      rx="6"
                      fill="#052e16"
                      stroke="#22c55e"
                      strokeDasharray="4 2"
                      strokeWidth="1.4"
                    />
                    <text
                      x={badgeCx}
                      y={badgeY + 13}
                      textAnchor="middle"
                      fill="#86efac"
                      fontSize="10"
                      fontWeight="800"
                      fontFamily="monospace"
                    >
                      TO BEAT {toBeatM.toFixed(1)}m
                    </text>
                  </g>
                );
              })()}
            </g>
          )}

          {/* 8b. DURCHGEZOGENE LANDUNGS-LINIE FÜR DIE GESPRUNGENE WEITE (Gold = Ziel erreicht/überboten, Koralle = unter To-Beat) */}
          {jumpedLine && jumpedM !== null && (
            <g>
              {(() => {
                const isShort = deltaVsToBeat !== null && deltaVsToBeat < 0;
                const mainColor = isShort ? "#f43f5e" : "#f59e0b";
                const brightColor = isShort ? "#fda4af" : "#fde68a";
                const bgColor = isShort ? "#3b0a18" : "#271804";
                const deltaStr =
                  deltaVsToBeat !== null
                    ? ` (${deltaVsToBeat >= 0 ? "+" : ""}${deltaVsToBeat.toFixed(1)})`
                    : "";
                const labelText = `WEITE ${jumpedM.toFixed(1)}m${deltaStr}`;
                const badgeW = deltaStr ? 148 : 112;
                const badgeCx = tbLine ? 464 : 390;
                const badgeY =
                  linesAreClose && tbLine && jumpedLine.y >= tbLine.y
                    ? jumpedLine.y + 6
                    : jumpedLine.y - 24;
                return (
                  <>
                    {/* Kräftige durchgezogene Landelinie mit hellem Kern + Dreieck-Markern am Hangrand */}
                    <line
                      x1={jumpedLine.leftX + 1}
                      y1={jumpedLine.y}
                      x2={jumpedLine.rightX - 1}
                      y2={jumpedLine.y}
                      stroke={mainColor}
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                    <line
                      x1={jumpedLine.leftX + 4}
                      y1={jumpedLine.y}
                      x2={jumpedLine.rightX - 4}
                      y2={jumpedLine.y}
                      stroke="#ffffff"
                      strokeOpacity="0.72"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                    <polygon
                      points={`${jumpedLine.leftX - 8},${jumpedLine.y - 6} ${jumpedLine.leftX + 4},${jumpedLine.y} ${jumpedLine.leftX - 8},${jumpedLine.y + 6}`}
                      fill={mainColor}
                      stroke="#ffffff"
                      strokeWidth="1"
                    />
                    <polygon
                      points={`${jumpedLine.rightX + 8},${jumpedLine.y - 6} ${jumpedLine.rightX - 4},${jumpedLine.y} ${jumpedLine.rightX + 8},${jumpedLine.y + 6}`}
                      fill={mainColor}
                      stroke="#ffffff"
                      strokeWidth="1"
                    />
                    <rect
                      x={badgeCx - badgeW / 2}
                      y={badgeY}
                      width={badgeW}
                      height="20"
                      rx="6"
                      fill={bgColor}
                      stroke={mainColor}
                      strokeWidth="1.8"
                    />
                    <text
                      x={badgeCx}
                      y={badgeY + 13.5}
                      textAnchor="middle"
                      fill={brightColor}
                      fontSize="10.2"
                      fontWeight="900"
                      fontFamily="monospace"
                    >
                      {labelText}
                    </text>
                  </>
                );
              })()}
            </g>
          )}

          {/* 9. Geschwungener Stadion-Auslauf (Bande + Zuschauerrund ganz unten) */}
          <path
            d={`M ${390 - BOT_HW - 26} ${BOT_Y} Q 390 ${BOT_Y + 34} ${390 + BOT_HW + 26} ${BOT_Y} L ${390 + BOT_HW + 26} 450 L ${390 - BOT_HW - 26} 450 Z`}
            fill="#0b1324"
          />
          <path
            d={`M ${390 - BOT_HW - 12} ${BOT_Y} Q 390 ${BOT_Y + 26} ${390 + BOT_HW + 12} ${BOT_Y}`}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="3.2"
            opacity="0.7"
          />

          {/* Spezial-Architektur Wisla: Bogenbrücke quer unter dem Auslauf */}
          {hill.hasBridgeOutrun && (
            <g>
              <path
                d={`M ${390 - BOT_HW - 8} ${BOT_Y + 14} Q 390 ${BOT_Y - 8} ${390 + BOT_HW + 8} ${BOT_Y + 14}`}
                fill="none"
                stroke="#f43f5e"
                strokeWidth="3.5"
                opacity="0.88"
              />
              <text x="390" y={BOT_Y + 27} textAnchor="middle" fill="#fda4af" fontSize="8.5" fontWeight="800">
                MALINKA-BRÜCKE (AUSLAUF)
              </text>
            </g>
          )}

          {/* 10. Animiertes Live-Windfeld entlang des Hangs (zonengenau bei In-Flight-Rekonstruktion) */}
          <g>
            {(hasLiveZones && flightReconstruction
              ? flightReconstruction.zones.map((z) => ({
                  frac: z.positionPct,
                  speedMs: z.speedMs ?? 0,
                  dir: z.direction === "none" ? "calm" : z.direction,
                  active: z.status !== "unreached",
                }))
              : [0.14, 0.34, 0.54, 0.74, 0.90].map((frac) => ({
                  frac,
                  speedMs: windMs,
                  dir: windDir,
                  active: true,
                }))
            ).map((item, idx) => {
              const sl = slopeAtFrac(item.frac);
              const opacity = item.active ? Math.min(0.95, Math.max(0.28, Math.abs(item.speedMs) / 1.4)) : 0.14;
              const col = sensorColor(item.dir);
              const isUp = item.dir === "headwind";
              const isDown = item.dir === "tailwind";
              const chevronPath = isUp
                ? "M -8 4 L 0 -5 L 8 4 M -8 11 L 0 2 L 8 11"
                : isDown
                  ? "M -8 -4 L 0 5 L 8 -4 M -8 -11 L 0 -2 L 8 -11"
                  : "M -7 0 L 7 0";
              return (
                <g
                  key={idx}
                  opacity={opacity}
                  className={isUp ? "wind-flow-up" : isDown ? "wind-flow-down" : undefined}
                >
                  {/* Strömungspfeil links am Hang */}
                  <g transform={`translate(${sl.leftX - 24}, ${sl.y})`}>
                    <path
                      d={chevronPath}
                      fill="none"
                      stroke={col}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                  {/* Strömungspfeil rechts am Hang */}
                  <g transform={`translate(${sl.rightX + 24}, ${sl.y})`}>
                    <path
                      d={chevronPath}
                      fill="none"
                      stroke={col}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                </g>
              );
            })}
          </g>

          {/* 10b. LINKE HANG-ZONEN-ANZEIGE: Entweder Live-Flugrekonstruktion (5/6 Zonen) ODER Durchgangs-Hangprofil (3 Zonen Modell) */}
          {hasLiveZones && flightReconstruction ? (
            <g>
              <rect
                x="10"
                y="156"
                width="132"
                height="20"
                rx="5"
                fill="rgba(5, 46, 22, 0.9)"
                stroke="#22c55e"
                strokeWidth="1"
              />
              <text x="76" y="169.5" textAnchor="middle" fill="#86efac" fontSize="8.2" fontWeight="800" letterSpacing="0.4">
                FLUG-ZONEN (REKONSTR.)
              </text>
              {flightReconstruction.zones.map((z) => {
                const sl = slopeAtFrac(z.positionPct);
                const yMid = Math.max(198, Math.min(410, sl.y));
                const isUnreached = z.status === "unreached";
                const isActive = z.status === "active" || z.status === "preliminary";
                const col =
                  z.direction === "none" ? "#64748b" : sensorColor(z.direction);
                return (
                  <g key={z.id} opacity={isUnreached ? 0.42 : 1}>
                    <line
                      x1="142"
                      y1={yMid}
                      x2={Math.max(146, sl.leftX - 34)}
                      y2={sl.y}
                      stroke={col}
                      strokeOpacity={isUnreached ? 0.2 : 0.48}
                      strokeWidth="1.2"
                      strokeDasharray="3 3"
                    />
                    <rect
                      x="10"
                      y={yMid - 15}
                      width="132"
                      height="30"
                      rx="6"
                      fill="rgba(9, 12, 18, 0.92)"
                      stroke={col}
                      strokeWidth={isActive ? 2 : 1.1}
                      strokeDasharray={z.status === "preliminary" ? "4 2" : undefined}
                    />
                    <text x="18" y={yMid - 3} fill="#94a3b8" fontSize="7.6" fontWeight="700">
                      {z.code} · {z.shortLabel.toUpperCase()}
                    </text>
                    <text
                      x="134"
                      y={yMid + 8}
                      textAnchor="end"
                      fill={isUnreached ? "#64748b" : col}
                      fontSize="11.5"
                      fontWeight="800"
                      fontFamily="monospace"
                    >
                      {z.speedMs !== null
                        ? `${z.status === "preliminary" ? "~" : ""}${z.speedMs > 0 ? "+" : ""}${z.speedMs.toFixed(2)}`
                        : "—"}
                    </text>
                    <text x="18" y={yMid + 9} fill="#64748b" fontSize="6.8" fontFamily="monospace">
                      {z.status === "locked"
                        ? "FIX"
                        : z.status === "active"
                          ? "LIVE"
                          : z.status === "preliminary"
                            ? "GLÄTTET"
                            : "NICHT ERR."}
                    </text>
                  </g>
                );
              })}
            </g>
          ) : roundSlopeProfile ? (
            <g>
              <rect
                x="10"
                y="174"
                width="132"
                height="19"
                rx="5"
                fill="rgba(15, 23, 42, 0.9)"
                stroke="#38bdf8"
                strokeOpacity="0.55"
                strokeWidth="1"
              />
              <text x="76" y="186.5" textAnchor="middle" fill="#bae6fd" fontSize="7.8" fontWeight="800" letterSpacing="0.4">
                HANGPROFIL (MODELL · {roundSlopeProfile.sampleCount})
              </text>
              {roundSlopeProfile.zones.map((z) => {
                const sl = slopeAtFrac(z.positionPct);
                const yMid = Math.max(216, Math.min(396, sl.y));
                const col = sensorColor(z.direction);
                return (
                  <g key={z.id}>
                    <line
                      x1="142"
                      y1={yMid}
                      x2={Math.max(146, sl.leftX - 34)}
                      y2={sl.y}
                      stroke={col}
                      strokeOpacity="0.4"
                      strokeWidth="1.2"
                      strokeDasharray="3 3"
                    />
                    <rect
                      x="10"
                      y={yMid - 15}
                      width="132"
                      height="30"
                      rx="6"
                      fill="rgba(9, 12, 18, 0.88)"
                      stroke={col}
                      strokeOpacity="0.72"
                      strokeWidth="1.2"
                    />
                    <text x="18" y={yMid - 3} fill="#94a3b8" fontSize="7.6" fontWeight="700">
                      {z.shortLabel.toUpperCase()}
                    </text>
                    <text
                      x="134"
                      y={yMid + 7}
                      textAnchor="end"
                      fill={col}
                      fontSize="11.5"
                      fontWeight="800"
                      fontFamily="monospace"
                    >
                      {z.speedMs > 0 ? "+" : ""}{z.speedMs.toFixed(2)} m/s
                    </text>
                    <text x="18" y={yMid + 9} fill="#64748b" fontSize="6.8">
                      {z.direction === "headwind" ? "▲ Aufwind" : z.direction === "tailwind" ? "▼ Rücken" : "• Ruhig"}
                    </text>
                  </g>
                );
              })}
            </g>
          ) : null}

          {/* Zentrales FIS-Live-Wind-HUD oben rechts im Himmel */}
          <g transform="translate(534, 16)">
            <rect
              width="230"
              height="84"
              rx="10"
              fill="rgba(9, 12, 18, 0.92)"
              stroke={windColor}
              strokeOpacity="0.82"
              strokeWidth="1.5"
            />
            <text x="14" y="18" fill="#8fa3bf" fontSize="9.5" fontWeight="700" letterSpacing="0.8">
              FIS WINDMITTEL
            </text>
            <text
              x="216"
              y="18"
              textAnchor="end"
              fill={windColor}
              fontSize="9.5"
              fontWeight="800"
            >
              {windDir === "headwind"
                ? "▲ AUFWIND"
                : windDir === "tailwind"
                  ? "▼ RÜCKENWIND"
                  : "• WINDSTILL"}
            </text>
            <text
              x="14"
              y="51"
              fill="#f8fafc"
              fontSize="24"
              fontWeight="800"
              fontFamily="monospace"
            >
              {data.windAverageMs !== null ? formatWind(data.windAverageMs) : "—"}
            </text>
            <text
              x="14"
              y="72"
              fill="#b9c1d0"
              fontSize="10.5"
              fontWeight="700"
              fontFamily="monospace"
            >
              {windCompPts !== null
                ? `Comp: ${windCompPts > 0 ? "+" : ""}${windCompPts.toFixed(1)} Pkt${windCompMeters !== null ? `  (≈ ${windCompMeters > 0 ? "+" : ""}${windCompMeters.toFixed(1)} m)` : ""}`
                : "Warte auf Wind-Kompensation…"}
            </text>
          </g>
        </svg>
      </div>

      {/* Kompakte Hang-Legende: klarer Unterschied zwischen To-Beat (Ziel) & Gesprungener Weite */}
      <div
        className="muted-text"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "0.75rem",
          fontSize: "0.7rem",
          marginTop: "0.45rem",
          padding: "0 0.15rem",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
          <span style={{ width: "16px", borderTop: "2.5px dashed #22c55e", display: "inline-block" }} />
          <span>To Beat (Ziel)</span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
          <span
            style={{
              width: "16px",
              height: "3.5px",
              borderRadius: "2px",
              background: "linear-gradient(90deg, #f59e0b 50%, #f43f5e 50%)",
              display: "inline-block",
            }}
          />
          <span>Gesprungen (Gold ≥ Ziel · Rot &lt; Ziel)</span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
          <span style={{ width: "12px", height: "2.5px", background: "#1d4ed8", display: "inline-block" }} />
          <span>K-Punkt</span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
          <span style={{ width: "12px", height: "2.5px", background: "#dc2626", display: "inline-block" }} />
          <span>HS</span>
        </span>
      </div>

      {/* Windkorridor-Balken + Wind-Trend (1-spaltig mobil, 2-spaltig desktop) */}
      <div className="wind-bottom-grid">
        <div className="kpi-box">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
            <span className="kpi-label">Windkorridor (Jury)</span>
            <span className={`pill ${inCorridor ? "green" : "red"} num`}>
              {formatWind(data.windAverageMs)} {inCorridor ? "OK" : "LIMIT"}
            </span>
          </div>
          <div
            style={{
              position: "relative",
              height: "12px",
              background: "#050608",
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
                background: "rgba(0, 210, 122, 0.22)",
                borderLeft: "1px solid #00d27a",
                borderRight: "1px solid #00d27a",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: 0,
                bottom: 0,
                width: "1px",
                background: "#525c70",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `calc(${needlePct}% - 4px)`,
                top: "1px",
                width: "8px",
                height: "8px",
                borderRadius: "999px",
                background: inCorridor ? "#00d4ff" : "#ff3b30",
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
              fontSize: "0.68rem",
              marginTop: "0.3rem",
            }}
          >
            <span>-2.5 Rücken</span>
            <span>0.0</span>
            <span>+2.5 Aufwind</span>
          </div>
        </div>

        <div className="kpi-box">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
            <span className="kpi-label">Wind-Verlauf</span>
            <span className="muted-text" style={{ fontSize: "0.68rem" }}>
              Grün = Aufwind · Rot = Rücken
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

      {/* Kompaktes Hang-Windprofil unter dem Windkorridor (Live-Flugzonen ODER Durchgangs-Modell) */}
      {hasLiveZones && flightReconstruction ? (
        <div className="kpi-box" style={{ marginTop: "0.6rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.45rem", flexWrap: "wrap", marginBottom: "0.45rem" }}>
            <span className="kpi-label">
              Rekonstruierte Flug-Windzonen (
              {flightReconstruction.phase === "flying"
                ? "Live im Flug"
                : flightReconstruction.jumperKey?.includes(":")
                  ? `Letzter Sprung · ${flightReconstruction.jumperKey.split(":").slice(1).join(":")}`
                  : "Eingefroren"}
              )
            </span>
            <span className="pill green num">
              {flightReconstruction.inFlightTickCount} Ticks · {flightReconstruction.elapsedFlightSec.toFixed(1)}s Flug
            </span>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${flightReconstruction.zones.length}, minmax(0, 1fr))`,
              gap: "0.35rem",
            }}
          >
            {flightReconstruction.zones.map((z) => {
              const col = z.direction === "none" ? "var(--muted)" : sensorColor(z.direction);
              return (
                <div
                  key={z.id}
                  style={{
                    textAlign: "center",
                    padding: "0.35rem 0.25rem",
                    borderRadius: "7px",
                    background: z.status === "active" ? "rgba(0, 212, 255, 0.1)" : "rgba(255,255,255,0.025)",
                    border: `1px ${z.status === "preliminary" ? "dashed" : "solid"} ${z.status === "unreached" ? "var(--border-subtle)" : col}`,
                    opacity: z.status === "unreached" ? 0.45 : 1,
                  }}
                >
                  <div className="num muted-text" style={{ fontSize: "0.62rem", fontWeight: 700 }}>
                    {z.code} · {z.shortLabel}
                  </div>
                  <div className="display-num" style={{ fontSize: "1.05rem", fontWeight: 800, color: col }}>
                    {z.speedMs !== null ? `${z.speedMs > 0 ? "+" : ""}${z.speedMs.toFixed(2)}` : "—"}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : roundSlopeProfile ? (
        <div className="kpi-box" style={{ marginTop: "0.6rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.45rem", flexWrap: "wrap", marginBottom: "0.4rem" }}>
            <span className="kpi-label">
              Hang-Windprofil (Modell aus {roundSlopeProfile.sampleCount} Sprüngen)
            </span>
            <span className="muted-text" style={{ fontSize: "0.7rem" }}>
              {roundSlopeProfile.shearSummary}
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "0.4rem" }}>
            {roundSlopeProfile.zones.map((z) => {
              const col = sensorColor(z.direction);
              return (
                <div
                  key={z.id}
                  style={{
                    textAlign: "center",
                    padding: "0.36rem 0.3rem",
                    borderRadius: "7px",
                    background: "rgba(255,255,255,0.025)",
                    border: `1px solid ${col}`,
                    borderColor: `${col}55`,
                  }}
                >
                  <div className="muted-text" style={{ fontSize: "0.64rem", fontWeight: 700 }}>
                    {z.label}
                  </div>
                  <div className="display-num" style={{ fontSize: "1.08rem", fontWeight: 800, color: col }}>
                    {z.speedMs > 0 ? "+" : ""}{z.speedMs.toFixed(2)} m/s
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* 5 Echte Sprungrichter-Noten (inkl. Streichnoten) */}
      {judgeScores.length > 0 && (
        <div className="kpi-box" style={{ marginTop: "0.6rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginBottom: "0.45rem" }}>
            <span className="kpi-label">
              Haltungsnoten · {data.currentJumper?.name}
            </span>
            {data.currentJumper?.judgeTotalPts !== null && data.currentJumper?.judgeTotalPts !== undefined && (
              <span className="pill blue num">
                Gesamt {data.currentJumper.judgeTotalPts.toFixed(1)} Pkt
              </span>
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "0.4rem" }}>
            {judgeScores.map((j) => (
              <div
                key={j.order}
                style={{
                  textAlign: "center",
                  padding: "0.35rem 0.25rem",
                  borderRadius: "7px",
                  background: j.discarded ? "rgba(255,255,255,0.02)" : "rgba(0,212,255,0.08)",
                  border: `1px solid ${j.discarded ? "var(--border-subtle)" : "rgba(0,212,255,0.28)"}`,
                  opacity: j.discarded ? 0.48 : 1,
                }}
                title={j.discarded ? "Streichnote (höchste/niedrigste Wertung)" : "Gewertete Note"}
              >
                <div className="num muted-text" style={{ fontSize: "0.64rem", fontWeight: 700 }}>
                  {j.nation || `R${j.order}`}
                </div>
                <div
                  className="display-num"
                  style={{
                    fontSize: "1.18rem",
                    fontWeight: 800,
                    textDecoration: j.discarded ? "line-through" : "none",
                  }}
                >
                  {j.score.toFixed(1)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Lokales Schanzen-Wetter (Open-Meteo an den exakten Schanzen-Koordinaten) */}
      {data.weather && (
        <div
          className="kpi-box"
          style={{
            marginTop: "0.6rem",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.55rem",
          }}
        >
          <div style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
            <IconWind size={14} style={{ color: "var(--sport-accent)" }} />
            <span className="kpi-label">Schanzen-Wetter ({hill.place})</span>
            <span className="pill muted">{data.weather.conditionLabel}</span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.85rem", fontSize: "0.78rem" }} className="num">
            <span>
              <strong style={{ color: "var(--text)" }}>{data.weather.temperatureC.toFixed(1)}°C</strong>
            </span>
            <span className="muted-text">
              Böen <strong style={{ color: "var(--text)" }}>{data.weather.windGustsMs.toFixed(1)} m/s</strong>
            </span>
            <span className="muted-text">
              Feuchte <strong style={{ color: "var(--text)" }}>{data.weather.humidityPct}%</strong>
            </span>
            {data.weather.precipitationMm > 0 && (
              <span style={{ color: "var(--sport-accent)" }}>
                Niederschlag {data.weather.precipitationMm.toFixed(1)} mm
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
