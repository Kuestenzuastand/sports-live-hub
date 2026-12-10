import { useMemo, useState } from "react";
import type { SkiJumpingHillProfile } from "../../../shared/hills";
import type { SkiJumpingStandingRow } from "../../../shared/ski-jumping";
import {
  computeCoachRequest,
  computeWindFairnessAndMovers,
  hillMeterValue,
} from "./analytics";
import { InrunWindTrendChart } from "./InrunWindTrendChart";
import { NationsTeamPanel } from "./NationsTeamPanel";

interface Props {
  hill: SkiJumpingHillProfile;
  rows: SkiJumpingStandingRow[];
  baseToBeatM: number;
  currentGate: number | null;
  compareBibA: number | null;
  compareBibB: number | null;
  selectedNations: string[];
  onToggleNation: (nat: string) => void;
  onSelectCompareA: (bib: number) => void;
  onSelectCompareB: (bib: number) => void;
}

function fmt(v: number | null, d = 1, plus = false): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${plus && v > 0 ? "+" : ""}${v.toFixed(d)}`;
}

function CompareBarRow({
  label,
  valA,
  valB,
  unit,
  higherIsBetter = true,
}: {
  label: string;
  valA: number | null;
  valB: number | null;
  unit: string;
  higherIsBetter?: boolean;
}) {
  const aWins =
    valA !== null && valB !== null && (higherIsBetter ? valA > valB : valA < valB);
  const bWins =
    valA !== null && valB !== null && (higherIsBetter ? valB > valA : valB < valA);
  const maxAbs = Math.max(Math.abs(valA ?? 0), Math.abs(valB ?? 0), 1);
  const pctA = Math.min(100, (Math.abs(valA ?? 0) / maxAbs) * 100);
  const pctB = Math.min(100, (Math.abs(valB ?? 0) / maxAbs) * 100);

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "92px 1fr 124px 1fr 92px",
        alignItems: "center",
        gap: "0.45rem",
        fontSize: "0.8rem",
        padding: "0.28rem 0",
        borderBottom: "1px solid rgba(35,50,77,0.5)",
      }}
    >
      <div className="right num" style={{ fontWeight: aWins ? 800 : 500, color: aWins ? "#38bdf8" : "var(--text)" }}>
        {valA !== null ? `${valA.toFixed(unit === "m/s" ? 2 : 1)} ${unit}` : "—"}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", background: "var(--bg)", height: "10px", borderRadius: "5px", overflow: "hidden" }}>
        <div style={{ width: `${pctA}%`, background: "#38bdf8", opacity: aWins ? 1 : 0.45 }} />
      </div>
      <div className="center muted-text" style={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
        {label}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-start", background: "var(--bg)", height: "10px", borderRadius: "5px", overflow: "hidden" }}>
        <div style={{ width: `${pctB}%`, background: "#fb923c", opacity: bWins ? 1 : 0.45 }} />
      </div>
      <div className="num" style={{ fontWeight: bWins ? 800 : 500, color: bWins ? "#fb923c" : "var(--text)" }}>
        {valB !== null ? `${valB.toFixed(unit === "m/s" ? 2 : 1)} ${unit}` : "—"}
      </div>
    </div>
  );
}

export function SkiJumpingTacticsPanel({
  hill,
  rows,
  baseToBeatM,
  currentGate,
  compareBibA,
  compareBibB,
  selectedNations,
  onToggleNation,
  onSelectCompareA,
  onSelectCompareB,
}: Props) {
  const [gateDelta, setGateDelta] = useState<number>(-1);
  const [windDeltaMs, setWindDeltaMs] = useState<number>(0);

  const coach = useMemo(
    () =>
      computeCoachRequest({
        hillSize: hill.hillSize,
        baseToBeatM,
        gateDelta,
        windDeltaMs,
      }),
    [hill.hillSize, baseToBeatM, gateDelta, windDeltaMs],
  );

  const fairness = useMemo(() => computeWindFairnessAndMovers(rows), [rows]);
  const meterVal = hillMeterValue(hill.hillSize);

  const jumperA =
    rows.find((r) => r.bib === compareBibA) ?? rows[0] ?? null;
  const jumperB =
    rows.find((r) => r.bib === compareBibB) ?? rows[1] ?? rows[0] ?? null;

  const totalDiffPts =
    jumperA?.totalPts !== null && jumperA && jumperB?.totalPts !== null && jumperB
      ? Number((jumperA.totalPts - jumperB.totalPts).toFixed(1))
      : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div className="grid-2">
        {/* 1. Coach-Request & 95%-HS-Rechner */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">🎯 Coach-Request &amp; 95%-HS-Rechner</h3>
              <div className="muted-text" style={{ fontSize: "0.75rem", marginTop: "0.14rem" }}>
                {hill.hillName} · {coach.meterValue} Pkt/m · 95%-HS-Pflichtweite:{" "}
                <strong className="num" style={{ color: "#fde047" }}>
                  {coach.min95DistanceM.toFixed(1)} m
                </strong>
              </div>
            </div>
            <button
              className="btn"
              style={{ fontSize: "0.74rem", padding: "0.22rem 0.55rem" }}
              onClick={() => {
                setGateDelta(0);
                setWindDeltaMs(0);
              }}
            >
              ↺ Reset
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginBottom: "0.85rem" }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", marginBottom: "0.25rem" }}>
                <span className="muted-text">
                  Trainer-Gate-Änderung {currentGate !== null ? `(aktuell Gate ${currentGate} → ${currentGate + gateDelta})` : ""}:
                </span>
                <strong className="num" style={{ color: gateDelta < 0 ? "#38bdf8" : "var(--text)" }}>
                  {gateDelta > 0 ? `+${gateDelta}` : gateDelta} Gate{Math.abs(gateDelta) === 1 ? "" : "s"} (
                  {fmt(coach.gateBonusPts, 1, true)} Pkt)
                </strong>
              </div>
              <input
                type="range"
                min={-3}
                max={2}
                step={1}
                value={gateDelta}
                onChange={(e) => setGateDelta(Number(e.target.value))}
                style={{ width: "100%" }}
              />
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", marginBottom: "0.25rem" }}>
                <span className="muted-text">Wind-Veränderung (Aufwind + / Rückenwind −):</span>
                <strong
                  className="num"
                  style={{ color: windDeltaMs > 0 ? "#86efac" : windDeltaMs < 0 ? "#fca5a5" : "var(--text)" }}
                >
                  {fmt(windDeltaMs, 2, true)} m/s ({fmt(coach.windDeltaPts, 1, true)} Pkt)
                </strong>
              </div>
              <input
                type="range"
                min={-1.5}
                max={1.5}
                step={0.1}
                value={windDeltaMs}
                onChange={(e) => setWindDeltaMs(Number(e.target.value))}
                style={{ width: "100%" }}
              />
            </div>
          </div>

          <div className="kpi-strip" style={{ marginBottom: "0.75rem" }}>
            <div className="kpi-box">
              <div className="kpi-label">Basis To Beat</div>
              <div className="kpi-val num">{baseToBeatM.toFixed(1)} m</div>
            </div>
            <div className="kpi-box" style={{ borderColor: "rgba(34,197,94,0.45)" }}>
              <div className="kpi-label">Neues To Beat</div>
              <div className="kpi-val num" style={{ color: "#86efac" }}>
                {coach.adjustedToBeatM.toFixed(1)} m
              </div>
            </div>
            <div className="kpi-box" style={{ borderColor: "rgba(250,204,21,0.45)" }}>
              <div className="kpi-label">95% HS Pflicht</div>
              <div className="kpi-val num" style={{ color: "#fde047" }}>
                {coach.min95DistanceM.toFixed(1)} m
              </div>
            </div>
          </div>

          {gateDelta < 0 ? (
            coach.bonusValidAtToBeat ? (
              <div className="pill green" style={{ width: "100%", justifyContent: "center", padding: "0.45rem 0.7rem" }}>
                ✅ Coach-Bonus gültig! {coach.adjustedToBeatM.toFixed(1)} m liegt über 95% HS ({coach.min95DistanceM.toFixed(1)} m).
              </div>
            ) : (
              <div className="pill red" style={{ width: "100%", justifyContent: "center", padding: "0.45rem 0.7rem" }}>
                ⚠️ Achtung 95%-Regel! Für den Gate-Bonus ({fmt(coach.gateBonusPts, 1, true)} Pkt) muss trotzdem mind.{" "}
                {coach.min95DistanceM.toFixed(1)} m gesprungen werden!
              </div>
            )
          ) : (
            <div className="pill muted" style={{ width: "100%", justifyContent: "center", padding: "0.45rem 0.7rem" }}>
              Schiebe Gate ins Minus (−1 bis −3), um einen Coach Request mit 95%-HS-Prüfung zu simulieren.
            </div>
          )}
        </div>

        {/* 2. Wind-Fairness & Aufholjagd-Radar */}
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">🌪️ Wind-Fairness &amp; Aufholjagd-Radar</h3>
            {fairness.gatesUsed.length > 0 && (
              <span className="pill blue num">
                Gates im Durchgang: {fairness.gatesUsed.join(" → ")}
              </span>
            )}
          </div>

          {rows.length > 0 ? (
            <div className="kpi-strip" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))" }}>
              <div className="kpi-box">
                <div className="kpi-label">🟢 Stärkster Aufwind</div>
                <div style={{ fontWeight: 800, marginTop: "0.2rem" }}>
                  {fairness.bestHeadwind?.name ?? "—"}
                </div>
                <div className="num" style={{ color: "#86efac", fontSize: "0.84rem" }}>
                  {fmt(fairness.bestHeadwind?.windMs ?? null, 2, true)} m/s ({fmt(fairness.bestHeadwind?.windComp ?? null, 1, true)} Pkt)
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">🔴 Schwerste Bedingungen</div>
                <div style={{ fontWeight: 800, marginTop: "0.2rem" }}>
                  {fairness.worstTailwind?.name ?? "—"}
                </div>
                <div className="num" style={{ color: "#fca5a5", fontSize: "0.84rem" }}>
                  {fmt(fairness.worstTailwind?.windMs ?? null, 2, true)} m/s ({fmt(fairness.worstTailwind?.windComp ?? null, 1, true)} Pkt)
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">🚀 Größte Aufholjagd</div>
                <div style={{ fontWeight: 800, marginTop: "0.2rem" }}>
                  {fairness.biggestClimber?.row.name ?? "—"}
                </div>
                <div className="num" style={{ color: "#38bdf8", fontSize: "0.84rem" }}>
                  {fairness.biggestClimber
                    ? `+${fairness.biggestClimber.gain} Plätze ↑ (→ P${fairness.biggestClimber.row.rank})`
                    : "Noch kein 2. Durchgang"}
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">⚡ Schnellster Anlauf</div>
                <div style={{ fontWeight: 800, marginTop: "0.2rem" }}>
                  {fairness.fastestInrun?.name ?? "—"}
                </div>
                <div className="num" style={{ color: "#fde047", fontSize: "0.84rem" }}>
                  {fairness.fastestInrun?.speedKmh ? `${fairness.fastestInrun.speedKmh.toFixed(1)} km/h` : "—"}
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">✨ Beste Haltungsnoten</div>
                <div style={{ fontWeight: 800, marginTop: "0.2rem" }}>
                  {fairness.bestStyle?.name ?? "—"}
                </div>
                <div className="num" style={{ color: "#c084fc", fontSize: "0.84rem" }}>
                  {fairness.bestStyle?.judgePts ? `${fairness.bestStyle.judgePts.toFixed(1)} Pkt.` : "—"}
                </div>
              </div>
            </div>
          ) : (
            <div className="muted-text" style={{ fontSize: "0.85rem" }}>
              Sobald Sprungdaten vorliegen, erscheinen hier automatisch Wind-Fairness, Aufholjagd &amp; Top-Speed.
            </div>
          )}
        </div>
      </div>

      {/* 3. 2-Springer-Direktvergleich (A vs. B) */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">⚖️ 2-Springer-Direktvergleich (Material, Stil &amp; Wind)</h3>
          {rows.length >= 2 && jumperA && jumperB && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
              <span style={{ color: "#38bdf8", fontWeight: 800, fontSize: "0.8rem" }}>A:</span>
              <select value={jumperA.bib} onChange={(e) => onSelectCompareA(Number(e.target.value))}>
                {rows.map((r) => (
                  <option key={r.bib} value={r.bib}>
                    P{r.rank ?? "—"} · {r.name} ({r.nation})
                  </option>
                ))}
              </select>
              <span style={{ color: "#fb923c", fontWeight: 800, fontSize: "0.8rem" }}>B:</span>
              <select value={jumperB.bib} onChange={(e) => onSelectCompareB(Number(e.target.value))}>
                {rows.map((r) => (
                  <option key={r.bib} value={r.bib}>
                    P{r.rank ?? "—"} · {r.name} ({r.nation})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {jumperA && jumperB ? (
          <>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.75rem",
                marginBottom: "0.75rem",
                padding: "0.6rem 0.85rem",
                background: "var(--bg-elev)",
                borderRadius: "10px",
                border: "1px solid var(--border)",
              }}
            >
              <div>
                <strong style={{ color: "#38bdf8", fontSize: "1rem" }}>{jumperA.name}</strong>{" "}
                <span className="muted-text num">({jumperA.nation} · P{jumperA.rank ?? "—"})</span>
              </div>
              {totalDiffPts !== null && (
                <span className="pill blue num">
                  Differenz: {totalDiffPts >= 0 ? "+" : ""}
                  {totalDiffPts.toFixed(1)} Pkt ≈ {totalDiffPts >= 0 ? "+" : ""}
                  {(totalDiffPts / meterVal).toFixed(1)} m
                </span>
              )}
              <div>
                <strong style={{ color: "#fb923c", fontSize: "1rem" }}>{jumperB.name}</strong>{" "}
                <span className="muted-text num">({jumperB.nation} · P{jumperB.rank ?? "—"})</span>
              </div>
            </div>

            <CompareBarRow label="Anlauf-Speed" valA={jumperA.speedKmh} valB={jumperB.speedKmh} unit="km/h" />
            <CompareBarRow label="Weite DG 1" valA={jumperA.r1Dist} valB={jumperB.r1Dist} unit="m" />
            <CompareBarRow label="Weite DG 2" valA={jumperA.r2Dist} valB={jumperB.r2Dist} unit="m" />
            <CompareBarRow label="Haltungsnoten" valA={jumperA.judgePts} valB={jumperB.judgePts} unit="Pkt" />
            <CompareBarRow label="Wind (m/s)" valA={jumperA.windMs} valB={jumperB.windMs} unit="m/s" />
            <CompareBarRow label="Wind-Comp" valA={jumperA.windComp} valB={jumperB.windComp} unit="Pkt" />
            <CompareBarRow label="Gate-Comp" valA={jumperA.gateComp} valB={jumperB.gateComp} unit="Pkt" />
            <CompareBarRow label="Gesamtpunkte" valA={jumperA.totalPts} valB={jumperB.totalPts} unit="Pkt" />
          </>
        ) : (
          <div className="muted-text" style={{ fontSize: "0.84rem" }}>
            Mindestens zwei Springer benötigt – wähle ein Event mit Sprungdaten.
          </div>
        )}
      </div>

      {/* 4. Anlaufspur- & Wind-Trend über den Durchgang */}
      <InrunWindTrendChart rows={rows} />

      {/* 5. Nationen-Check & Virtuelle Team-/Super-Team-Wertung */}
      <NationsTeamPanel
        rows={rows}
        hillSize={hill.hillSize}
        selectedNations={selectedNations}
        onToggleNation={onToggleNation}
      />
    </div>
  );
}
