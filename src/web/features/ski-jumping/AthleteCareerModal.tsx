import { useEffect, useMemo, useState } from "react";
import type {
  AthleteCareerProfile,
  AthleteCareerResult,
  AthleteResultCategoryFilter,
  SkiCupCode,
  SkiCupStandingsSeasonPayload,
} from "../../../shared/ski-jumping";
import { AppSheet } from "../../components/AppSheet";
import { getSkiJumpingAthleteCareer, getSkiJumpingStandings } from "../../lib/api";

interface Props {
  competitorId: string | null;
  fallbackName?: string;
  fallbackNation?: string;
  onClose: () => void;
}

const CATEGORY_FILTERS: Array<{ id: AthleteResultCategoryFilter; label: string }> = [
  { id: "ALL", label: "Alle" },
  { id: "WC", label: "Weltcup" },
  { id: "4HT", label: "Vierschanzentournee" },
  { id: "WSC", label: "WM" },
  { id: "OWG", label: "Olympia" },
  { id: "SFWC", label: "Skiflug-WM" },
  { id: "SF", label: "Skifliegen" },
  { id: "GP", label: "Grand Prix" },
  { id: "COC", label: "COC" },
  { id: "OTHER", label: "Weitere" },
];

const KNOWN_MAIN_CATS = new Set(["WC", "WSC", "OWG", "SFWC", "GP", "COC"]);

function matchesCategory(r: AthleteCareerResult, cat: AthleteResultCategoryFilter): boolean {
  if (cat === "ALL") return true;
  if (cat === "4HT") return r.isFourHills;
  if (cat === "SF") return r.isSkiFlying;
  if (cat === "OTHER") return !KNOWN_MAIN_CATS.has(r.categoryCode);
  return r.categoryCode === cat;
}

function formatDateDe(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function positionColor(pos: number | null): string {
  if (pos === 1) return "#fbbf24";
  if (pos === 2) return "#e2e8f0";
  if (pos === 3) return "#fb923c";
  if (pos !== null && pos <= 10) return "#38bdf8";
  if (pos === null) return "#f87171";
  return "var(--text-secondary)";
}

export function AthleteCareerModal({
  competitorId,
  fallbackName,
  fallbackNation,
  onClose,
}: Props) {
  const [profile, setProfile] = useState<AthleteCareerProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState<AthleteResultCategoryFilter>("ALL");
  const [season, setSeason] = useState<string>("ALL");
  const [onlyIndividual, setOnlyIndividual] = useState<boolean>(false);
  const [podiumFilter, setPodiumFilter] = useState<"all" | "top3" | "win">("all");
  const [placeSearch, setPlaceSearch] = useState<string>("");
  const [visibleLimit, setVisibleLimit] = useState<number>(80);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [modalTab, setModalTab] = useState<"results" | "cups">("results");
  const [cupHistory, setCupHistory] = useState<
    Array<{
      seasonCode: number;
      seasonLabel: string;
      ranks: Partial<Record<SkiCupCode, { rank: number; points: number }>>;
    }>
  >([]);
  const [cupsLoading, setCupsLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!competitorId) {
      setProfile(null);
      setError(null);
      setCupHistory([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setModalTab("results");
    setCategory("ALL");
    setSeason("ALL");
    setOnlyIndividual(false);
    setPodiumFilter("all");
    setPlaceSearch("");
    setVisibleLimit(80);

    getSkiJumpingAthleteCareer(competitorId)
      .catch(async (apiErr) => {
        const cdnResp = await fetch(
          `https://kuestenzuastand.github.io/fis-skispringen-kalender/athletes/${encodeURIComponent(competitorId)}.json`,
        );
        if (cdnResp.ok) {
          return (await cdnResp.json()) as AthleteCareerProfile;
        }
        throw apiErr;
      })
      .then((res) => {
        if (!cancelled) setProfile(res);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [competitorId, retryNonce]);

  // Wenn Nutzer auf "Cups & Verlauf" wechselt: Saison-Wertungen (2018-2027) für diesen Athleten auslesen
  useEffect(() => {
    if (modalTab !== "cups" || !competitorId || cupHistory.length > 0) return;
    let cancelled = false;
    setCupsLoading(true);
    const now = new Date();
    const curSeason = now.getMonth() + 1 >= 7 ? now.getFullYear() + 1 : now.getFullYear();
    const seasons = Array.from({ length: 10 }, (_, i) => curSeason - i);

    Promise.all(
      seasons.map((s) =>
        getSkiJumpingStandings(s)
          .catch(async () => {
            const r = await fetch(
              `https://kuestenzuastand.github.io/fis-skispringen-kalender/standings/${s}.json`,
            );
            if (!r.ok) return null;
            return (await r.json()) as SkiCupStandingsSeasonPayload;
          })
          .catch(() => null),
      ),
    )
      .then((payloads) => {
        if (cancelled) return;
        const rows: Array<{
          seasonCode: number;
          seasonLabel: string;
          ranks: Partial<Record<SkiCupCode, { rank: number; points: number }>>;
        }> = [];
        for (const p of payloads) {
          if (!p?.cups) continue;
          const ranks: Partial<Record<SkiCupCode, { rank: number; points: number }>> = {};
          for (const gender of ["m", "l"] as const) {
            const gCups = p.cups[gender] ?? {};
            for (const cupCode of ["WC", "4H", "SF", "RAW", "GP", "COC"] as SkiCupCode[]) {
              const hit = (gCups[cupCode] ?? []).find((e) => e.competitorId === competitorId);
              if (hit) {
                ranks[cupCode] = { rank: hit.rank, points: hit.points };
              }
            }
          }
          if (Object.keys(ranks).length > 0) {
            rows.push({
              seasonCode: p.seasonCode,
              seasonLabel: p.seasonLabel,
              ranks,
            });
          }
        }
        rows.sort((a, b) => b.seasonCode - a.seasonCode);
        setCupHistory(rows);
      })
      .finally(() => {
        if (!cancelled) setCupsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [modalTab, competitorId, cupHistory.length]);

  const categoryCounts = useMemo(() => {
    const all = profile?.results ?? [];
    const map = new Map<AthleteResultCategoryFilter, number>();
    for (const f of CATEGORY_FILTERS) {
      map.set(f.id, all.filter((r) => matchesCategory(r, f.id)).length);
    }
    return map;
  }, [profile]);

  const filteredResults = useMemo(() => {
    const all = profile?.results ?? [];
    const q = placeSearch.trim().toLowerCase();
    return all.filter((r) => {
      if (!matchesCategory(r, category)) return false;
      if (season !== "ALL" && r.season !== season) return false;
      if (onlyIndividual && (r.isTeam || r.isQualification)) return false;
      if (podiumFilter === "top3" && (r.position === null || r.position > 3)) return false;
      if (podiumFilter === "win" && r.position !== 1) return false;
      if (q && !r.place.toLowerCase().includes(q) && !r.country.toLowerCase().includes(q) && !r.discipline.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [profile, category, season, onlyIndividual, podiumFilter, placeSearch]);

  const stats = useMemo(() => {
    let wins = 0;
    let podiums = 0;
    let top10 = 0;
    let best: number | null = null;
    for (const r of filteredResults) {
      if (r.position === null) continue;
      if (r.position === 1) wins += 1;
      if (r.position <= 3) podiums += 1;
      if (r.position <= 10) top10 += 1;
      if (best === null || r.position < best) best = r.position;
    }
    return {
      starts: filteredResults.length,
      wins,
      podiums,
      top10,
      best,
    };
  }, [filteredResults]);

  const title = profile?.name ?? fallbackName ?? "FIS Athleten-Profil";
  const subtitleParts = [
    profile?.nation ?? fallbackNation ?? null,
    profile?.club ?? null,
    profile?.age ? `${profile.age} Jahre` : null,
    profile?.skis ? `Ski: ${profile.skis}` : null,
  ].filter(Boolean);

  return (
    <AppSheet
      open={Boolean(competitorId)}
      title={title}
      subtitle={subtitleParts.join(" · ") || "FIS Karriere-Ergebnisse"}
      onClose={onClose}
    >
      {loading ? (
        <div className="panel muted-text">Lade gesamte FIS-Karrierehistorie…</div>
      ) : error ? (
        <div className="err-banner" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
          <span>FIS-Profil konnte nicht geladen werden: {error}</span>
          <button type="button" className="btn" onClick={() => setRetryNonce((n) => n + 1)}>
            Erneut versuchen
          </button>
        </div>
      ) : profile ? (
        <>
          {/* Steckbrief-Zeile + direkter Link zu FIS */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.45rem",
              fontSize: "0.74rem",
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
              {profile.nation && <span className="pill blue">{profile.nation}</span>}
              {profile.fisCode && <span className="pill muted num">FIS #{profile.fisCode}</span>}
              {profile.birthdate && <span className="pill muted num">Geb. {profile.birthdate}</span>}
              <span className="pill muted num">{profile.seasons.length} Saisons</span>
            </div>
            <a
              href={profile.fisProfileUrl}
              target="_blank"
              rel="noreferrer"
              className="btn"
              style={{ fontSize: "0.71rem", padding: "0.22rem 0.5rem", textDecoration: "none" }}
            >
              FIS-Datenbank ↗
            </a>
          </div>

          {/* Tab-Switch: Ergebnisse vs. Cups & Saison-Verlauf */}
          <div style={{ display: "flex", gap: "0.35rem" }}>
            <button
              type="button"
              className={`btn ${modalTab === "results" ? "primary" : ""}`}
              style={{ flex: 1, justifyContent: "center" }}
              onClick={() => setModalTab("results")}
            >
              Ergebnisse ({profile.results.length})
            </button>
            <button
              type="button"
              className={`btn ${modalTab === "cups" ? "primary" : ""}`}
              style={{ flex: 1, justifyContent: "center" }}
              onClick={() => setModalTab("cups")}
            >
              Cups &amp; Verlauf
            </button>
          </div>

          {modalTab === "cups" ? (
            cupsLoading ? (
              <div className="panel muted-text">Lade Cup-Historie der letzten 10 Saisons…</div>
            ) : cupHistory.length === 0 ? (
              <div className="panel muted-text">Keine Cup-Endplatzierungen in den letzten 10 Saisons gefunden.</div>
            ) : (
              <>
                {/* SVG Weltcup-Verlaufskurve über die Jahre */}
                {(() => {
                  const wcPts = [...cupHistory]
                    .filter((h) => h.ranks.WC)
                    .reverse();
                  if (wcPts.length < 2) return null;
                  const maxRank = Math.max(30, ...wcPts.map((x) => x.ranks.WC!.rank));
                  const w = 420;
                  const h = 136;
                  const padLeft = 36;
                  const padRight = 22;
                  const padY = 22;
                  const pts = wcPts.map((item, idx) => {
                    const x = padLeft + (idx / (wcPts.length - 1)) * (w - padLeft - padRight);
                    const rk = item.ranks.WC!.rank;
                    const y = padY + ((rk - 1) / Math.max(1, maxRank - 1)) * (h - padY * 2 - 12);
                    return { x, y, rk, label: item.seasonLabel.slice(-5) };
                  });
                  const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
                  return (
                    <div className="kpi-box">
                      <div className="kpi-label" style={{ marginBottom: "0.35rem" }}>
                        Gesamtweltcup-Verlauf (Platzierung pro Saison)
                      </div>
                      <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: "block", height: "auto" }}>
                        <line x1={padLeft - 8} y1={padY} x2={w - padRight + 6} y2={padY} stroke="rgba(245,184,46,0.28)" strokeDasharray="3 3" />
                        <text x={padLeft - 12} y={padY + 3} textAnchor="end" fill="#fbbf24" fontSize="8" fontFamily="monospace">1.</text>
                        <polyline fill="none" stroke="#00d4ff" strokeWidth="2.4" points={poly} />
                        {pts.map((p) => (
                          <g key={p.label}>
                            <circle cx={p.x} cy={p.y} r="4" fill={p.rk <= 3 ? "#fbbf24" : "#00d4ff"} stroke="#090c12" strokeWidth="1.4" />
                            <text x={p.x} y={p.y - 8} textAnchor="middle" fill="#e2e8f0" fontSize="9" fontWeight="700" fontFamily="monospace">
                              {p.rk}.
                            </text>
                            <text x={p.x} y={h - 4} textAnchor="middle" fill="#8fa3bf" fontSize="8" fontFamily="monospace">
                              {p.label}
                            </text>
                          </g>
                        ))}
                      </svg>
                    </div>
                  );
                })()}

                {/* Saison-für-Saison Cup-Tabelle (kompakt, inkl. COC wenn vorhanden) */}
                {(() => {
                  const hasCoc = cupHistory.some((r) => Boolean(r.ranks.COC));
                  const cols: Array<{ code: SkiCupCode; label: string }> = [
                    { code: "WC", label: "WC" },
                    { code: "4H", label: "4HT" },
                    { code: "SF", label: "Flug" },
                    { code: "RAW", label: "RAW" },
                    { code: "GP", label: "GP" },
                    ...(hasCoc ? [{ code: "COC" as SkiCupCode, label: "COC" }] : []),
                  ];
                  return (
                    <div className="table-wrap">
                      <table className="data-table" style={{ fontSize: "0.73rem" }}>
                        <thead>
                          <tr>
                            <th style={{ padding: "0.42rem 0.4rem" }}>Saison</th>
                            {cols.map((c) => (
                              <th key={c.code} className="right" style={{ padding: "0.42rem 0.35rem" }}>
                                {c.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {cupHistory.map((row) => (
                            <tr key={row.seasonCode}>
                              <td className="num" style={{ fontWeight: 700, padding: "0.4rem 0.4rem" }}>
                                {row.seasonLabel}
                              </td>
                              {cols.map((c) => {
                                const entry = row.ranks[c.code];
                                return (
                                  <td key={c.code} className="right num" style={{ padding: "0.4rem 0.35rem" }}>
                                    {entry ? (
                                      <span style={{ color: positionColor(entry.rank), fontWeight: entry.rank <= 3 ? 800 : 600 }}>
                                        {entry.rank}.{" "}
                                        <span className="muted-text" style={{ fontSize: "0.64rem" }}>
                                          ({entry.points})
                                        </span>
                                      </span>
                                    ) : (
                                      <span className="muted-text">—</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              </>
            )
          ) : (
            <>
          {/* Dynamische Karriere-KPIs für den aktiven Filter */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "0.35rem" }}>
            <div className="kpi-box" style={{ textAlign: "center", padding: "0.4rem 0.25rem" }}>
              <div className="kpi-label">Starts</div>
              <div className="kpi-val num" style={{ fontSize: "1.15rem" }}>{stats.starts}</div>
            </div>
            <div className="kpi-box" style={{ textAlign: "center", padding: "0.4rem 0.25rem" }}>
              <div className="kpi-label">Siege</div>
              <div className="kpi-val num" style={{ fontSize: "1.15rem", color: "#fbbf24" }}>{stats.wins}</div>
            </div>
            <div className="kpi-box" style={{ textAlign: "center", padding: "0.4rem 0.25rem" }}>
              <div className="kpi-label">Podeste</div>
              <div className="kpi-val num" style={{ fontSize: "1.15rem", color: "#38bdf8" }}>{stats.podiums}</div>
            </div>
            <div className="kpi-box" style={{ textAlign: "center", padding: "0.4rem 0.25rem" }}>
              <div className="kpi-label">Top 10</div>
              <div className="kpi-val num" style={{ fontSize: "1.15rem" }}>{stats.top10}</div>
            </div>
            <div className="kpi-box" style={{ textAlign: "center", padding: "0.4rem 0.25rem" }}>
              <div className="kpi-label">Bestes</div>
              <div className="kpi-val num" style={{ fontSize: "1.15rem", color: positionColor(stats.best) }}>
                {stats.best !== null ? `${stats.best}.` : "—"}
              </div>
            </div>
          </div>

          {/* Kategorie-Filter-Chips (Weltcup, Vierschanzentournee, WM, Olympia, Skifliegen, GP, COC...) */}
          <div>
            <div className="kpi-label" style={{ marginBottom: "0.35rem" }}>Wettbewerb-Filter</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem" }}>
              {CATEGORY_FILTERS.map((f) => {
                const count = categoryCounts.get(f.id) ?? 0;
                if (f.id !== "ALL" && count === 0) return null;
                return (
                  <button
                    key={f.id}
                    type="button"
                    className={`btn ${category === f.id ? "primary" : ""}`}
                    style={{ padding: "0.24rem 0.5rem", fontSize: "0.72rem" }}
                    onClick={() => {
                      setCategory(f.id);
                      setVisibleLimit(80);
                    }}
                  >
                    <span>{f.label}</span>
                    <span className="num" style={{ opacity: 0.72, fontSize: "0.66rem" }}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Saison-Filter + Ortssuche + Quick-Toggles */}
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "0.45rem" }}>
            <select
              value={season}
              onChange={(e) => {
                setSeason(e.target.value);
                setVisibleLimit(80);
              }}
              aria-label="Saison filtern"
            >
              <option value="ALL">Alle Saisons ({profile.seasons.length})</option>
              {profile.seasons.map((s) => (
                <option key={s} value={s}>
                  Saison {s}
                </option>
              ))}
            </select>

            <input
              type="text"
              placeholder="Ort suchen (z.B. Innsbruck)…"
              value={placeSearch}
              onChange={(e) => setPlaceSearch(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem" }}>
            <button
              type="button"
              className={`btn ${onlyIndividual ? "active-live" : ""}`}
              style={{ padding: "0.22rem 0.5rem", fontSize: "0.71rem" }}
              onClick={() => setOnlyIndividual((v) => !v)}
            >
              Nur Einzel (ohne Quali/Team)
            </button>
            <button
              type="button"
              className={`btn ${podiumFilter === "top3" ? "active-live" : ""}`}
              style={{ padding: "0.22rem 0.5rem", fontSize: "0.71rem" }}
              onClick={() => setPodiumFilter((v) => (v === "top3" ? "all" : "top3"))}
            >
              Nur Podeste (Top 3)
            </button>
            <button
              type="button"
              className={`btn ${podiumFilter === "win" ? "active-live" : ""}`}
              style={{ padding: "0.22rem 0.5rem", fontSize: "0.71rem" }}
              onClick={() => setPodiumFilter((v) => (v === "win" ? "all" : "win"))}
            >
              Nur Siege (1.)
            </button>
          </div>

          {/* Ergebnisliste */}
          <div className="lb-list">
            {filteredResults.slice(0, visibleLimit).map((r, idx) => {
              const pCol = positionColor(r.position);
              return (
                <a
                  key={`${r.raceId}-${idx}`}
                  href={r.fisUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="lb-item"
                  style={{ textDecoration: "none", color: "inherit", display: "block" }}
                  title="Offizielles FIS-Einzelergebnis öffnen"
                >
                  <div className="lb-row" style={{ padding: "0.52rem 0.7rem" }}>
                    <div className="lb-left">
                      <span
                        className="lb-rank num"
                        style={{
                          minWidth: "34px",
                          color: pCol,
                          fontSize: r.position !== null && r.position <= 3 ? "1.18rem" : "1rem",
                        }}
                      >
                        {r.position !== null ? `${r.position}.` : r.positionText}
                      </span>
                      <div className="lb-identity">
                        <div className="lb-name-line" style={{ fontSize: "0.84rem" }}>
                          <span>{r.place}</span>
                          {r.country && <span className="muted-text num" style={{ fontSize: "0.72rem" }}>{r.country}</span>}
                          {r.isFourHills && <span className="pill yellow" style={{ fontSize: "0.6rem" }}>4HT</span>}
                          {r.categoryCode === "OWG" && <span className="pill yellow" style={{ fontSize: "0.6rem" }}>Olympia</span>}
                          {r.categoryCode === "WSC" && <span className="pill purple" style={{ fontSize: "0.6rem" }}>WM</span>}
                          {r.categoryCode === "SFWC" && <span className="pill purple" style={{ fontSize: "0.6rem" }}>Skiflug-WM</span>}
                          {r.isSkiFlying && r.categoryCode !== "SFWC" && (
                            <span className="pill blue" style={{ fontSize: "0.6rem" }}>Fliegen</span>
                          )}
                        </div>
                        <div className="lb-sub-line num">
                          <span>{formatDateDe(r.date)}</span>
                          <span>· {r.season}</span>
                          <span>· {r.categoryCode}</span>
                          <span>· {r.discipline}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </a>
              );
            })}

            {filteredResults.length === 0 && (
              <div className="muted-text center" style={{ padding: "1.4rem 1rem", fontSize: "0.82rem" }}>
                Keine Ergebnisse für diesen Filter gefunden.
              </div>
            )}
          </div>

          {filteredResults.length > visibleLimit && (
            <button
              type="button"
              className="btn"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={() => setVisibleLimit((n) => n + 100)}
            >
              Weitere anzeigen ({filteredResults.length - visibleLimit} übrig)
            </button>
          )}
            </>
          )}
        </>
      ) : null}
    </AppSheet>
  );
}
