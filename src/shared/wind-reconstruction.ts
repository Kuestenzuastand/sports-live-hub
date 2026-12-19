import type { SkiJumpingStandingRow, WindHistoryPoint, WindSensorReading } from "./ski-jumping";

export interface WindZoneDefinition {
  id: number;
  code: string;
  label: string;
  shortLabel: string;
  /** Normierte Hangposition (0 = Schanzentisch, 1 = Auslauf) */
  positionPct: number;
  /** Zeitfenster-Start ab Schanzentisch in Sekunden */
  startSec: number;
  /** Zeitfenster-Ende ab Schanzentisch in Sekunden (Infinity für letzte Zone) */
  endSec: number;
}

export type ReconstructedZoneStatus = "locked" | "active" | "preliminary" | "unreached";

export interface ReconstructedWindZone {
  id: number;
  code: string;
  label: string;
  shortLabel: string;
  positionPct: number;
  startSec: number;
  endSec: number;
  speedMs: number | null;
  direction: WindSensorReading["direction"] | "none";
  status: ReconstructedZoneStatus;
  tickCount: number;
}

export type FlightPhase = "waiting" | "flying" | "landed";

export interface FlightTickInput {
  jumperKey: string;
  timestampMs: number;
  windAvgMs: number;
  /** True, sobald Anlaufgeschwindigkeit gemessen wurde (Springer im Absprung/Flug) */
  hasTakeoffSpeed?: boolean;
  /** True, sobald offizielle Weite / Landung vorliegt */
  hasLanded?: boolean;
}

export interface FlightReconstructionSnapshot {
  jumperKey: string | null;
  phase: FlightPhase;
  elapsedFlightSec: number;
  inFlightTickCount: number;
  avgTickIntervalSec: number | null;
  /** True nur wenn mindestens 3 echte In-Flight-Ticks eingetroffen sind */
  hasLiveZoneReconstruction: boolean;
  zones: ReconstructedWindZone[];
}

export interface RoundSlopeZoneEstimate {
  id: "upper" | "middle" | "lower";
  label: string;
  shortLabel: string;
  positionPct: number;
  speedMs: number;
  direction: WindSensorReading["direction"];
}

export interface RoundSlopeProfileEstimate {
  sampleCount: number;
  distanceSpreadM: number;
  zones: RoundSlopeZoneEstimate[];
  shearSummary: string;
}

export function classifyWindDirection(speedMs: number | null): WindSensorReading["direction"] | "none" {
  if (speedMs === null || !Number.isFinite(speedMs)) return "none";
  if (speedMs > 0.12) return "headwind";
  if (speedMs < -0.12) return "tailwind";
  return "calm";
}

function clampWind(v: number): number {
  return Number(Math.max(-6, Math.min(6, v)).toFixed(2));
}

/**
 * Konfigurierbare Hang-Zonen-Zeitfenster ab Schanzentisch:
 * - Normalschanze (HS < 115): 5 Zonen (~3,3 s Flugdauer)
 * - Großschanze (HS 115–165): 5 Zonen (0,0–0,8–1,6–2,5–3,4–∞ s)
 * - Skiflugschanze (HS > 165): 6 Zonen (~7,0 s Flugdauer)
 */
export function getWindZoneDefinitions(hillSize: number): WindZoneDefinition[] {
  if (hillSize > 165) {
    return [
      { id: 1, code: "W1", label: "Schanzentisch", shortLabel: "Tisch", positionPct: 0.12, startSec: 0.0, endSec: 1.1 },
      { id: 2, code: "W2", label: "Oberer Hang", shortLabel: "Oben", positionPct: 0.28, startSec: 1.1, endSec: 2.3 },
      { id: 3, code: "W3", label: "Vorbau / Flug", shortLabel: "Vorbau", positionPct: 0.44, startSec: 2.3, endSec: 3.6 },
      { id: 4, code: "W4", label: "Mittlerer Hang", shortLabel: "Mitte", positionPct: 0.60, startSec: 3.6, endSec: 4.9 },
      { id: 5, code: "W5", label: "K-Punkt-Bereich", shortLabel: "K-Pkt", positionPct: 0.76, startSec: 4.9, endSec: 6.2 },
      { id: 6, code: "W6", label: "HS / Auslauf", shortLabel: "Auslauf", positionPct: 0.91, startSec: 6.2, endSec: Number.POSITIVE_INFINITY },
    ];
  }
  if (hillSize < 115) {
    return [
      { id: 1, code: "W1", label: "Schanzentisch", shortLabel: "Tisch", positionPct: 0.14, startSec: 0.0, endSec: 0.65 },
      { id: 2, code: "W2", label: "Oberer Hang", shortLabel: "Oben", positionPct: 0.33, startSec: 0.65, endSec: 1.3 },
      { id: 3, code: "W3", label: "Mittlerer Hang", shortLabel: "Mitte", positionPct: 0.52, startSec: 1.3, endSec: 2.0 },
      { id: 4, code: "W4", label: "K-Punkt-Bereich", shortLabel: "K-Pkt", positionPct: 0.72, startSec: 2.0, endSec: 2.7 },
      { id: 5, code: "W5", label: "HS / Auslauf", shortLabel: "Auslauf", positionPct: 0.90, startSec: 2.7, endSec: Number.POSITIVE_INFINITY },
    ];
  }
  return [
    { id: 1, code: "W1", label: "Schanzentisch", shortLabel: "Tisch", positionPct: 0.14, startSec: 0.0, endSec: 0.8 },
    { id: 2, code: "W2", label: "Oberer Hang", shortLabel: "Oben", positionPct: 0.33, startSec: 0.8, endSec: 1.6 },
    { id: 3, code: "W3", label: "Mittlerer Hang", shortLabel: "Mitte", positionPct: 0.52, startSec: 1.6, endSec: 2.5 },
    { id: 4, code: "W4", label: "K-Punkt-Bereich", shortLabel: "K-Pkt", positionPct: 0.72, startSec: 2.5, endSec: 3.4 },
    { id: 5, code: "W5", label: "HS / Auslauf", shortLabel: "Auslauf", positionPct: 0.90, startSec: 3.4, endSec: Number.POSITIVE_INFINITY },
  ];
}

/**
 * Entfernt Anlauf-Vorlauf (identische Startwerte) und eingefrorene Nachlauf-Duplikate nach der Landung.
 */
export function trimFlightWindSeries(rawAverages: number[]): number[] {
  const valid = rawAverages.filter((v) => Number.isFinite(v));
  if (valid.length <= 1) return valid;

  // 1. Vorlauf kürzen: wenn mehrere identische Startwerte vorliegen (z. B. 0.00 auf dem Anlauf),
  // startet Tick k=1 am ersten sich ändernden Wert (bzw. dem letzten Vorlaufwert davor, falls alle != 0).
  let startIdx = 0;
  while (startIdx + 1 < valid.length && Math.abs(valid[startIdx + 1] - valid[startIdx]) < 1e-6) {
    startIdx += 1;
  }
  if (startIdx > 0 && Math.abs(valid[startIdx]) < 1e-6 && startIdx + 1 < valid.length) {
    startIdx += 1;
  }

  // 2. Nachlauf kürzen: eingefrorene identische Endwerte nach der Landung abschneiden
  let endIdx = valid.length - 1;
  while (endIdx > startIdx && Math.abs(valid[endIdx] - valid[endIdx - 1]) < 1e-6) {
    endIdx -= 1;
  }

  return valid.slice(startIdx, endIdx + 1);
}

/**
 * Berechnet den geglätteten Block-Wind zwischen Tick a und Tick b (1-indiziert, a=0 => w_0 = 0):
 * w_{a->b} = (b * w_bar[b] - a * w_bar[a]) / (b - a)
 */
export function computeBlockInverseWind(
  averages: number[],
  aIndex1Based: number,
  bIndex1Based: number,
): number | null {
  if (bIndex1Based <= aIndex1Based || bIndex1Based < 1 || bIndex1Based > averages.length) {
    return null;
  }
  const wb = averages[bIndex1Based - 1];
  const wa = aIndex1Based > 0 ? averages[aIndex1Based - 1] : 0;
  if (!Number.isFinite(wb) || !Number.isFinite(wa)) return null;
  const raw = (bIndex1Based * wb - aIndex1Based * wa) / (bIndex1Based - aIndex1Based);
  return clampWind(raw);
}

/**
 * Batch-Rekonstruktion aller Hang-Zonen aus einer bereinigten oder rohen Zeitreihe
 * mit fixem Zeitintervall dtSec (z. B. 0.5 s).
 */
export function reconstructWindZonesBatch(
  rawAverages: number[],
  dtSec: number,
  hillSize = 140,
): ReconstructedWindZone[] {
  const defs = getWindZoneDefinitions(hillSize);
  const series = trimFlightWindSeries(rawAverages);
  if (series.length === 0 || dtSec <= 0) {
    return defs.map((d) => ({
      ...d,
      speedMs: null,
      direction: "none",
      status: "unreached",
      tickCount: 0,
    }));
  }

  let prevEndTick = 0;
  return defs.map((d) => {
    // Ticks k (1..N) mit Flugzeit t = k * dtSec im Fenster (startSec, endSec]
    let zoneEndTick = prevEndTick;
    for (let k = prevEndTick + 1; k <= series.length; k += 1) {
      const tSec = k * dtSec;
      if (tSec <= d.endSec + 1e-6) {
        zoneEndTick = k;
      } else {
        break;
      }
    }

    const tickCount = zoneEndTick - prevEndTick;
    if (tickCount <= 0) {
      return {
        ...d,
        speedMs: null,
        direction: "none",
        status: "unreached",
        tickCount: 0,
      };
    }

    const speedMs = computeBlockInverseWind(series, prevEndTick, zoneEndTick);
    prevEndTick = zoneEndTick;
    return {
      ...d,
      speedMs,
      direction: classifyWindDirection(speedMs),
      status: "locked",
      tickCount,
    };
  });
}

interface InternalTick {
  tSec: number;
  avgMs: number;
  rawTimestampMs: number;
}

/**
 * Echtzeit-Zustandsmaschine (Live State Machine) zur tick-weisen Rekonstruktion der
 * 5 (bzw. 6) Hang-Zonen während des Flugs.
 */
export class WindFlightReconstructor {
  private readonly hillSize: number;
  private readonly fixedDtSec: number | null;
  private jumperKey: string | null = null;
  private phase: FlightPhase = "waiting";
  private baselineWind: number | null = null;
  private flightStartMs: number | null = null;
  private landedAtMs: number | null = null;
  private ticks: InternalTick[] = [];
  private lockedZoneValues = new Map<number, { speedMs: number; tickCount: number }>();

  constructor(hillSize = 140, fixedDtSec: number | null = null) {
    this.hillSize = hillSize;
    this.fixedDtSec = fixedDtSec;
  }

  private get maxFlightSec(): number {
    if (this.hillSize > 165) return 7.0;
    if (this.hillSize < 115) return 3.2;
    return 4.0;
  }

  public reset(jumperKey: string | null = null): void {
    this.jumperKey = jumperKey;
    this.phase = "waiting";
    this.baselineWind = null;
    this.flightStartMs = null;
    this.landedAtMs = null;
    this.ticks = [];
    this.lockedZoneValues.clear();
  }

  public pushTick(input: FlightTickInput): FlightReconstructionSnapshot {
    if (input.jumperKey !== this.jumperKey) {
      this.reset(input.jumperKey);
    }

    if (!Number.isFinite(input.windAvgMs)) {
      return this.getSnapshot();
    }

    // 1. Warten auf den Absprung (Anlauf-Vorlauf verwerfen)
    if (this.phase === "waiting") {
      if (this.baselineWind === null) {
        this.baselineWind = input.windAvgMs;
        // Sobald Anlaufgeschwindigkeit vorliegt (Absprung am Schanzentisch), startet Flug direkt mit Tick 1 (auch bei 0.00 m/s!)
        if (input.hasTakeoffSpeed) {
          this.phase = "flying";
          this.flightStartMs = input.timestampMs;
          this.ticks.push({
            tSec: this.fixedDtSec ?? 0.4,
            avgMs: input.windAvgMs,
            rawTimestampMs: input.timestampMs,
          });
          if (input.hasLanded) {
            this.landedAtMs = input.timestampMs;
          }
        }
        return this.getSnapshot();
      }

      const changed = Math.abs(input.windAvgMs - this.baselineWind) >= 1e-6;
      // Sobald Anlaufgeschwindigkeit vorliegt (Absprung am Schanzentisch) ODER sich der Wind ändert -> Tick 1!
      if (!changed && !input.hasTakeoffSpeed) {
        return this.getSnapshot();
      }

      this.phase = "flying";
      this.flightStartMs = input.timestampMs;
      this.ticks.push({
        tSec: this.fixedDtSec ?? 0.4,
        avgMs: input.windAvgMs,
        rawTimestampMs: input.timestampMs,
      });
      if (input.hasLanded) {
        this.landedAtMs = input.timestampMs;
      }
      return this.getSnapshot();
    }

    // 2. Bereits final gelandet → eingefrorene Werte ignorieren
    if (this.phase === "landed") {
      return this.getSnapshot();
    }

    // 3. Im Flug (oder kurz nach Landung, wenn der finale Wind-Tick noch 50–2000ms nach der Weite eintrifft)
    const lastTick = this.ticks[this.ticks.length - 1];
    const isDuplicate = lastTick && Math.abs(input.windAvgMs - lastTick.avgMs) < 1e-6;

    if (input.hasLanded && this.landedAtMs === null) {
      this.landedAtMs = input.timestampMs;
    }

    if (isDuplicate) {
      const msSinceLast = lastTick ? input.timestampMs - lastTick.rawTimestampMs : 0;
      // 3a. Nach Landung (Weite liegt vor): > 1.8s kein neuer Windwert mehr -> Abschluss-Tick & einfrieren
      if (this.landedAtMs !== null && input.timestampMs - this.landedAtMs >= 1800) {
        if (lastTick && lastTick.tSec < this.maxFlightSec - 0.4) {
          const rawElapsed =
            ((this.landedAtMs - (this.flightStartMs ?? this.landedAtMs)) / 1000) + 0.4;
          const endSec = Math.max(lastTick.tSec + 0.4, Math.min(rawElapsed, this.maxFlightSec));
          this.ticks.push({
            tSec: endSec,
            avgMs: input.windAvgMs,
            rawTimestampMs: this.landedAtMs,
          });
        }
        this.phase = "landed";
        return this.getSnapshot();
      }
      // 3b. Im fixedDt-Batch-Modus (Tests): >= 2 identische Folge-Ticks -> Landung
      if (this.fixedDtSec !== null) {
        if (msSinceLast >= this.fixedDtSec * 1500) {
          this.phase = "landed";
        }
        return this.getSnapshot();
      }
      // 3c. Rapid AnyCable-Bursts (< 750ms) ignorieren
      if (msSinceLast < 750 || this.landedAtMs !== null) {
        return this.getSnapshot();
      }
      // 3d. Aktiver Flug mit stabilem Wind (>= 750ms später, noch nicht gelandet):
      //     Konstanter laufender Mittelwert ist echte Information (Zone hat exakt diesen Wind!)
      const rawElapsed =
        ((input.timestampMs - (this.flightStartMs ?? input.timestampMs)) / 1000) + 0.4;
      if (rawElapsed <= this.maxFlightSec) {
        const elapsedSec = Math.max((lastTick?.tSec ?? 0) + 0.4, Math.min(rawElapsed, this.maxFlightSec));
        this.ticks.push({
          tSec: elapsedSec,
          avgMs: input.windAvgMs,
          rawTimestampMs: input.timestampMs,
        });
      }
      return this.getSnapshot();
    }

    const nextIdx = this.ticks.length + 1;
    let elapsedSec: number;
    if (this.fixedDtSec !== null) {
      elapsedSec = nextIdx * this.fixedDtSec;
    } else {
      const rawElapsed =
        ((input.timestampMs - (this.flightStartMs ?? input.timestampMs)) / 1000) + 0.4;
      // FIS/Berkutschi publiziert den finalen Landewind oft einige Sekunden nach realem Touchdown:
      // auf physikalisch plausible Flugdauer begrenzen, damit die letzte Zone exakt gewichtet wird!
      const capped = Math.min(rawElapsed, this.maxFlightSec);
      elapsedSec = Math.max((lastTick?.tSec ?? 0) + 0.2, capped);
    }

    this.ticks.push({
      tSec: elapsedSec,
      avgMs: input.windAvgMs,
      rawTimestampMs: input.timestampMs,
    });

    // Wenn bereits gelandet UND dieser finale veränderte Wind-Tick verarbeitet wurde -> Flug abschließen!
    if (this.landedAtMs !== null) {
      this.phase = "landed";
    }

    return this.getSnapshot();
  }

  public getSnapshot(): FlightReconstructionSnapshot {
    const defs = getWindZoneDefinitions(this.hillSize);
    const n = this.ticks.length;
    const elapsedFlightSec = n > 0 ? Number(this.ticks[n - 1].tSec.toFixed(2)) : 0;

    let avgTickIntervalSec: number | null = this.fixedDtSec;
    if (avgTickIntervalSec === null && n >= 2) {
      const spanSec = (this.ticks[n - 1].rawTimestampMs - this.ticks[0].rawTimestampMs) / 1000;
      if (spanSec > 0) {
        avgTickIntervalSec = Number((spanSec / (n - 1)).toFixed(2));
      }
    }

    // Stückweise-konstante Windsegmente zwischen aufeinanderfolgenden Ticks (t_{k-1}, t_k] berechnen:
    // w_seg = (t_k * w_bar[k] - t_{k-1} * w_bar[k-1]) / (t_k - t_{k-1})
    // Reduziert sich bei feinen Ticks exakt auf die Block-Inverse, füllt aber auch bei gröberem
    // 1–2s-Takt alle tatsächlich durchflogenen Zwischenzonen lückenlos (keine künstlichen "—"-Löcher!).
    const segments: Array<{ t0: number; t1: number; wind: number }> = [];
    for (let i = 0; i < n; i += 1) {
      const t0 = i === 0 ? 0 : this.ticks[i - 1].tSec;
      const w0 = i === 0 ? 0 : this.ticks[i - 1].avgMs;
      const t1 = this.ticks[i].tSec;
      const w1 = this.ticks[i].avgMs;
      const dt = t1 - t0;
      if (dt > 1e-6) {
        segments.push({ t0, t1, wind: clampWind((t1 * w1 - t0 * w0) / dt) });
      }
    }

    const tMax = n > 0 ? this.ticks[n - 1].tSec : 0;
    let prevZoneSpeed: number | null = null;
    const zones: ReconstructedWindZone[] = [];

    for (const def of defs) {
      const zStart = def.startSec;
      const zEnd = Number.isFinite(def.endSec) ? def.endSec : Math.max(zStart + 0.8, tMax);

      // Noch nicht erreicht, wenn der Flug diese Zone noch gar nicht betreten hat
      if (n === 0 || tMax <= zStart + 1e-6) {
        zones.push({
          ...def,
          speedMs: null,
          direction: "none",
          status: "unreached",
          tickCount: 0,
        });
        continue;
      }

      const zonePassed =
        this.phase === "landed" || tMax > def.endSec + 1e-6;

      // Falls Zone bereits eingerastet wurde, eingefrorenen Wert beibehalten
      const locked = this.lockedZoneValues.get(def.id);
      if (locked && zonePassed) {
        prevZoneSpeed = locked.speedMs;
        zones.push({
          ...def,
          speedMs: locked.speedMs,
          direction: classifyWindDirection(locked.speedMs),
          status: "locked",
          tickCount: locked.tickCount,
        });
        continue;
      }

      // Zeitgewichteter Durchschnitt aller Windsegmente innerhalb [zStart, zEnd]
      let weightSum = 0;
      let valSum = 0;
      let directTicks = 0;
      for (let i = 0; i < n; i += 1) {
        const t = this.ticks[i].tSec;
        if (t > zStart + 1e-6 && t <= def.endSec + 1e-6) {
          directTicks += 1;
        }
      }
      for (const seg of segments) {
        const ovStart = Math.max(zStart, seg.t0);
        const ovEnd = Math.min(zEnd, seg.t1);
        const ov = ovEnd - ovStart;
        if (ov > 1e-6) {
          weightSum += ov;
          valSum += ov * seg.wind;
        }
      }

      if (weightSum <= 1e-6) {
        zones.push({
          ...def,
          speedMs: null,
          direction: "none",
          status: "unreached",
          tickCount: 0,
        });
        continue;
      }

      const rawZoneWind = valSum / weightSum;
      const effectiveTickCount = Math.max(1, directTicks);

      // Anti-Zappel-Glättung für den allerersten Tick einer neu betretenen Zone
      let computedWind = clampWind(rawZoneWind);
      let status: ReconstructedZoneStatus = zonePassed ? "locked" : "active";
      if (!zonePassed && directTicks === 1 && prevZoneSpeed !== null) {
        computedWind = clampWind(0.55 * rawZoneWind + 0.45 * prevZoneSpeed);
        status = "preliminary";
      }

      if (zonePassed) {
        this.lockedZoneValues.set(def.id, { speedMs: computedWind, tickCount: effectiveTickCount });
      }

      prevZoneSpeed = computedWind;
      zones.push({
        ...def,
        speedMs: computedWind,
        direction: classifyWindDirection(computedWind),
        status,
        tickCount: effectiveTickCount,
      });
    }

    return {
      jumperKey: this.jumperKey,
      phase: this.phase,
      elapsedFlightSec,
      inFlightTickCount: n,
      avgTickIntervalSec,
      // Ab 2 Flug-Ticks (oder abgeschlossenem Sprung mit mind. 1 gemessenem Flug-Tick) konsistent aktiv!
      hasLiveZoneReconstruction: n >= 2 || (this.phase === "landed" && n >= 1),
      zones,
    };
  }
}

/**
 * Löst ein kleines 3x3-Gleichungssystem M * x = rhs per Gauß-Elimination mit Pivotisierung.
 */
function solve3x3(M: number[][], rhs: number[]): [number, number, number] | null {
  const A = M.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < 3; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < 3; r += 1) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    }
    if (Math.abs(A[pivot][col]) < 1e-9) return null;
    if (pivot !== col) {
      const tmp = A[col];
      A[col] = A[pivot];
      A[pivot] = tmp;
    }
    const div = A[col][col];
    for (let j = col; j <= 3; j += 1) A[col][j] /= div;
    for (let r = 0; r < 3; r += 1) {
      if (r === col) continue;
      const factor = A[r][col];
      for (let j = col; j <= 3; j += 1) A[r][j] -= factor * A[col][j];
    }
  }
  return [A[0][3], A[1][3], A[2][3]];
}

/**
 * Fallback-Hangprofil (3 Zonen: Oben / Mitte / Unten) aus einem Durchgang per
 * Tikhonov-regularisierter Regression (Smoothness-Constraint aus Turn 2/4/5),
 * wenn der öffentliche Feed nur 1 finalen Windwert pro Sprung liefert.
 */
export function estimateRoundSlopeProfile(
  standings: SkiJumpingStandingRow[],
  windHistory: WindHistoryPoint[],
  kPoint: number,
  hillSize: number,
): RoundSlopeProfileEstimate | null {
  const samples: Array<{ distM: number; windMs: number }> = [];

  for (const r of standings) {
    const dist = r.r2Dist ?? r.r1Dist;
    if (dist !== null && r.windMs !== null && Number.isFinite(dist) && Number.isFinite(r.windMs)) {
      samples.push({ distM: dist, windMs: r.windMs });
    }
  }
  if (samples.length < 5) {
    for (const h of windHistory) {
      if (h.distanceM !== null && Number.isFinite(h.distanceM) && Number.isFinite(h.windMs)) {
        samples.push({ distM: h.distanceM, windMs: h.windMs });
      }
    }
  }

  if (samples.length < 5) return null;

  const recent = samples.slice(0, 30);
  const dists = recent.map((s) => s.distM);
  const minDist = Math.min(...dists);
  const maxDist = Math.max(...dists);
  const spread = Number((maxDist - minDist).toFixed(1));
  const avgAll = recent.reduce((acc, s) => acc + s.windMs, 0) / recent.length;

  // Für jeden Sprung weitenabhängige Sektor-Gewichte (Oben 0..0.45*K, Mitte 0.45*K..0.88*K, Unten > 0.88*K)
  const b1 = kPoint * 0.48;
  const b2 = kPoint * 0.88;
  const ATA = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const ATy = [0, 0, 0];

  for (const s of recent) {
    const d = Math.max(b1 + 5, s.distM);
    const w1 = Math.min(d, b1) / d;
    const w2 = Math.max(0, Math.min(d, b2) - b1) / d;
    const w3 = Math.max(0, d - b2) / d;
    const row = [w1, w2, w3];
    for (let i = 0; i < 3; i += 1) {
      ATy[i] += row[i] * s.windMs;
      for (let j = 0; j < 3; j += 1) {
        ATA[i][j] += row[i] * row[j];
      }
    }
  }

  // Glättungs-Regularisierung (Smoothness-Constraint L^T L) + sanfter Prior Richtung Durchgangsschnitt
  const smoothLambda = spread >= 18 ? 0.35 : 1.1;
  const priorEps = 0.08;
  // L^T L für (w1-w2)^2 + (w2-w3)^2 = [[1,-1,0],[-1,2,-1],[0,-1,1]]
  const LTL = [
    [1, -1, 0],
    [-1, 2, -1],
    [0, -1, 1],
  ];

  for (let i = 0; i < 3; i += 1) {
    ATy[i] += priorEps * avgAll;
    for (let j = 0; j < 3; j += 1) {
      ATA[i][j] += smoothLambda * LTL[i][j] + (i === j ? priorEps : 0);
    }
  }

  const sol = solve3x3(ATA, ATy);
  if (!sol) return null;

  const [u, m, l] = sol.map((v) => clampWind(v));
  const diffLowHigh = Number((l - u).toFixed(2));
  let shearSummary = "Gleichmäßiges Windprofil entlang des Hangs";
  if (diffLowHigh >= 0.28) {
    shearSummary = "Unten stärkerer Aufwind (bzw. weniger Rückenwind) als am Tisch";
  } else if (diffLowHigh <= -0.28) {
    shearSummary = "Oben am Tisch günstiger als im unteren Landebereich";
  }

  const zones: RoundSlopeZoneEstimate[] = [
    {
      id: "upper",
      label: `Oberer Hang (0–${Math.round(b1)}m)`,
      shortLabel: "Oben",
      positionPct: 0.22,
      speedMs: u,
      direction: classifyWindDirection(u) === "none" ? "calm" : (classifyWindDirection(u) as WindSensorReading["direction"]),
    },
    {
      id: "middle",
      label: `Mittlerer Hang (${Math.round(b1)}–${Math.round(b2)}m)`,
      shortLabel: "Mitte",
      positionPct: 0.54,
      speedMs: m,
      direction: classifyWindDirection(m) === "none" ? "calm" : (classifyWindDirection(m) as WindSensorReading["direction"]),
    },
    {
      id: "lower",
      label: `Landezone (${Math.round(b2)}–${hillSize}m)`,
      shortLabel: "Unten",
      positionPct: 0.84,
      speedMs: l,
      direction: classifyWindDirection(l) === "none" ? "calm" : (classifyWindDirection(l) as WindSensorReading["direction"]),
    },
  ];

  return {
    sampleCount: recent.length,
    distanceSpreadM: spread,
    zones,
    shearSummary,
  };
}
