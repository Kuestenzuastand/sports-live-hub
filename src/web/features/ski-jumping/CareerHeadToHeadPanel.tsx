import { useEffect, useMemo, useState } from "react";
import type {
  AthleteCareerProfile,
  AthleteCareerResult,
  OverallWcEntry,
} from "../../../shared/ski-jumping";
import { getSkiJumpingAthleteCareer } from "../../lib/api";

interface Props {
  menStandings: OverallWcEntry[];
  womenStandings: OverallWcEntry[];
  onOpenCareer?: (athlete: { competitorId: string; name: string; nation: string }) => void;
}

type H2hCategory = "ALL" | "WC" | "4HT" | "WSC" | "OWG" | "SF";

const H2H_CATS: Array<{ id: H2hCategory; label: string }> = [
  { id: "ALL", label: "Alle Bewerbe" },
  { id: "WC", label: "Weltcup" },
  { id: "4HT", label: "Vierschanzentournee" },
  { id: "WSC", label: "WM" },
  { id: "OWG", label: "Olympia" },
  { id: "SF", label: "Skifliegen" },
];

function matchCat(r: AthleteCareerResult, cat: H2hCategory): boolean {
  if (r.isQualification || r.isTeam) return false;
  if (cat === "ALL") return true;
  if (cat === "4HT") return r.isFourHills;
  if (cat === "SF") return r.isSkiFlying;
  return r.categoryCode === cat;
}

async function loadCareerSafe(id: string): Promise<AthleteCareerProfile> {
  return getSkiJumpingAthleteCareer(id).catch(async () => {
    const r = await fetch(
      `https://kuestenzuastand.github.io/fis-skispringen-kalender/athletes/${encodeURIComponent(id)}.json`,
    );
    if (!r.ok) throw new Error("Karrieredaten nicht verfügbar");
    return (await r.json()) as AthleteCareerProfile;
  });
}

export function CareerHeadToHeadPanel({ menStandings, womenStandings, onOpenCareer }: Props) {
  const [gender, setGender] = useState<"m" | "l">("m");
  const pool = useMemo(
    () => (gender === "l" ? womenStandings : menStandings).filter((a) => Boolean(a.competitorId)),
    [gender, menStandings, womenStandings],
  );

  const [idA, setIdA] = useState<string>("");
  const [idB, setIdB] = useState<string>("");
  const [cat, setCat] = useState<H2hCategory>("WC");
  const [profA, setProfA] = useState<AthleteCareerProfile | null>(null);
  const [profB, setProfB] = useState<AthleteCareerProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (pool.length >= 2) {
      if (!pool.some((p) => p.competitorId === idA)) setIdA(pool[0].competitorId ?? "");
      if (!pool.some((p) => p.competitorId === idB)) setIdB(pool[1].competitorId ?? "");
    }
  }, [pool, idA, idB]);

  useEffect(() => {
    if (!idA || !idB) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([loadCareerSafe(idA), loadCareerSafe(idB)])
      .then(([a, b]) => {
        if (!cancelled) {
          setProfA(a);
          setProfB(b);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idA, idB]);

  const analysis = useMemo(() => {
    if (!profA || !profB) return null;
    const listA = profA.results.filter((r) => matchCat(r, cat) && r.position !== null);
    const listB = profB.results.filter((r) => matchCat(r, cat) && r.position !== null);

    const summarize = (list: AthleteCareerResult[]) => ({
      starts: list.length,
      wins: list.filter((r) => r.position === 1).length,
      podiums: list.filter((r) => (r.position ?? 99) <= 3).length,
      top10: list.filter((r) => (r.position ?? 99) <= 10).length,
      best: list.length > 0 ? Math.min(...list.map((r) => r.position ?? 999)) : null,
    });

    const mapB = new Map<string, AthleteCareerResult>();
    for (const r of listB) mapB.set(r.raceId, r);

    const shared: Array<{
      raceId: string;
      date: string;
      season: string;
      place: string;
      country: string;
      categoryCode: string;
      posA: number;
      posB: number;
      winner: "A" | "B" | "TIE";
      fisUrl: string;
    }> = [];

    let winsA = 0;
    let winsB = 0;
    let ties = 0;
    for (const rA of listA) {
      const rB = mapB.get(rA.raceId);
      if (!rB || rA.position === null || rB.position === null) continue;
      const winner: "A" | "B" | "TIE" =
        rA.position < rB.position ? "A" : rB.position < rA.position ? "B" : "TIE";
      if (winner === "A") winsA += 1;
      else if (winner === "B") winsB += 1;
      else ties += 1;
      shared.push({
        raceId: rA.raceId,
        date: rA.date,
        season: rA.season,
        place: rA.place,
        country: rA.country,
        categoryCode: rA.categoryCode,
        posA: rA.position,
        posB: rB.position,
        winner,
        fisUrl: rA.fisUrl,
      });
    }

    shared.sort((a, b) => b.date.localeCompare(a.date));

    return {
      statsA: summarize(listA),
      statsB: summarize(listB),
      winsA,
      winsB,
      ties,
      shared,
    };
  }, [profA, profB, cat]);

  const metrics = analysis
    ? [
        { label: "Direkte Duelle", a: analysis.winsA, b: analysis.winsB },
        { label: "Siege (1.)", a: analysis.statsA.wins, b: analysis.statsB.wins },
        { label: "Podeste (Top 3)", a: analysis.statsA.podiums, b: analysis.statsB.podiums },
        { label: "Top-10-Plätze", a: analysis.statsA.top10, b: analysis.statsB.top10 },
        { label: "Einzel-Starts", a: analysis.statsA.starts, b: analysis.statsB.starts },
      ]
    : [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Karriere Head-to-Head</h3>
            <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "2px" }}>
              Direktvergleich zweier Springer über alle gemeinsamen FIS-Einzelwettkämpfe
            </div>
          </div>
          <div style={{ display: "flex", gap: "0.3rem" }}>
            <button type="button" className={`btn ${gender === "m" ? "primary" : ""}`} onClick={() => setGender("m")}>
              Herren
            </button>
            <button type="button" className={`btn ${gender === "l" ? "primary" : ""}`} onClick={() => setGender("l")}>
              Damen
            </button>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "0.55rem", marginBottom: "0.65rem" }}>
          <div>
            <div className="kpi-label" style={{ color: "#00d4ff", marginBottom: "0.25rem" }}>Springer A</div>
            <select value={idA} onChange={(e) => setIdA(e.target.value)} style={{ width: "100%" }}>
              {pool.map((p) => (
                <option key={p.competitorId} value={p.competitorId ?? ""}>
                  #{p.rank} {p.name} ({p.nation})
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="kpi-label" style={{ color: "#ff8a3d", marginBottom: "0.25rem" }}>Springer B</div>
            <select value={idB} onChange={(e) => setIdB(e.target.value)} style={{ width: "100%" }}>
              {pool.map((p) => (
                <option key={p.competitorId} value={p.competitorId ?? ""}>
                  #{p.rank} {p.name} ({p.nation})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem" }}>
          {H2H_CATS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`btn ${cat === c.id ? "primary" : ""}`}
              style={{ padding: "0.24rem 0.52rem", fontSize: "0.72rem" }}
              onClick={() => setCat(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="panel muted-text">Vergleiche Karriere-Ergebnisse…</div>
      ) : profA && profB && analysis ? (
        <>
          {/* Großes Duell-Scoreboard */}
          <div className="panel">
            <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: "0.75rem", marginBottom: "0.85rem" }}>
              <div
                style={{ cursor: onOpenCareer ? "pointer" : "default" }}
                onClick={() => onOpenCareer?.({ competitorId: profA.competitorId, name: profA.name, nation: profA.nation })}
              >
                <div className="kpi-label" style={{ color: "#00d4ff" }}>{profA.nation} · {profA.seasons.length} Saisons</div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: "1.3rem", fontWeight: 800 }}>
                  {profA.name}
                </div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div className="kpi-label">Direkt-Bilanz</div>
                <div className="display-num" style={{ fontSize: "1.8rem", fontWeight: 900, letterSpacing: "0.04em" }}>
                  <span style={{ color: "#00d4ff" }}>{analysis.winsA}</span>
                  <span className="muted-text" style={{ margin: "0 0.35rem" }}>:</span>
                  <span style={{ color: "#ff8a3d" }}>{analysis.winsB}</span>
                </div>
                {analysis.ties > 0 && (
                  <div className="muted-text num" style={{ fontSize: "0.68rem" }}>
                    +{analysis.ties} Unentschieden
                  </div>
                )}
              </div>
              <div
                style={{ textAlign: "right", cursor: onOpenCareer ? "pointer" : "default" }}
                onClick={() => onOpenCareer?.({ competitorId: profB.competitorId, name: profB.name, nation: profB.nation })}
              >
                <div className="kpi-label" style={{ color: "#ff8a3d" }}>{profB.nation} · {profB.seasons.length} Saisons</div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: "1.3rem", fontWeight: 800 }}>
                  {profB.name}
                </div>
              </div>
            </div>

            {metrics.map((m) => {
              const max = Math.max(1, m.a, m.b);
              return (
                <div key={m.label} className="compare-bar-row">
                  <span className="num right" style={{ fontWeight: 800, color: "#00d4ff" }}>{m.a}</span>
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <div style={{ width: `${(m.a / max) * 100}%`, height: "9px", borderRadius: "4px", background: "#00d4ff" }} />
                  </div>
                  <span className="center muted-text" style={{ fontSize: "0.72rem", fontWeight: 700 }}>{m.label}</span>
                  <div>
                    <div style={{ width: `${(m.b / max) * 100}%`, height: "9px", borderRadius: "4px", background: "#ff8a3d" }} />
                  </div>
                  <span className="num" style={{ fontWeight: 800, color: "#ff8a3d" }}>{m.b}</span>
                </div>
              );
            })}
          </div>

          {/* Gemeinsame Wettkämpfe */}
          <div className="panel">
            <div className="panel-header">
              <h4 className="panel-title">Gemeinsame Einzel-Wettkämpfe</h4>
              <span className="pill muted num">{analysis.shared.length} Duelle</span>
            </div>
            <div className="lb-list">
              {analysis.shared.slice(0, 40).map((d) => (
                <a
                  key={d.raceId}
                  href={d.fisUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="lb-item"
                  style={{ textDecoration: "none", color: "inherit", display: "block" }}
                >
                  <div className="lb-row" style={{ padding: "0.48rem 0.72rem" }}>
                    <div className="lb-identity">
                      <div className="lb-name-line" style={{ fontSize: "0.83rem" }}>
                        <span>{d.place}</span>
                        <span className="muted-text num" style={{ fontSize: "0.71rem" }}>{d.country}</span>
                        <span className="pill muted" style={{ fontSize: "0.6rem" }}>{d.categoryCode}</span>
                      </div>
                      <div className="lb-sub-line num">
                        <span>{d.date.split("-").reverse().join(".")}</span>
                        <span>· {d.season}</span>
                      </div>
                    </div>
                    <div className="num" style={{ display: "flex", alignItems: "center", gap: "0.45rem", fontSize: "0.86rem", fontWeight: 800 }}>
                      <span
                        style={{
                          padding: "2px 7px",
                          borderRadius: "5px",
                          background: d.winner === "A" ? "rgba(0,212,255,0.18)" : "transparent",
                          color: d.winner === "A" ? "#00d4ff" : "var(--muted)",
                        }}
                      >
                        {d.posA}.
                      </span>
                      <span className="muted-text" style={{ fontSize: "0.72rem" }}>vs</span>
                      <span
                        style={{
                          padding: "2px 7px",
                          borderRadius: "5px",
                          background: d.winner === "B" ? "rgba(255,138,61,0.18)" : "transparent",
                          color: d.winner === "B" ? "#ff8a3d" : "var(--muted)",
                        }}
                      >
                        {d.posB}.
                      </span>
                    </div>
                  </div>
                </a>
              ))}
              {analysis.shared.length === 0 && (
                <div className="muted-text center" style={{ padding: "1.4rem", fontSize: "0.82rem" }}>
                  Keine gemeinsamen Einzel-Starts in dieser Kategorie.
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
