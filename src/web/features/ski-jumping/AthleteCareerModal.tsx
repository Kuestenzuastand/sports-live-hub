import { useEffect, useMemo, useState } from "react";
import type {
  AthleteCareerProfile,
  AthleteCareerResult,
  AthleteResultCategoryFilter,
} from "../../../shared/ski-jumping";
import { AppSheet } from "../../components/AppSheet";
import { getSkiJumpingAthleteCareer } from "../../lib/api";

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

  useEffect(() => {
    if (!competitorId) {
      setProfile(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCategory("ALL");
    setSeason("ALL");
    setOnlyIndividual(false);
    setPodiumFilter("all");
    setPlaceSearch("");
    setVisibleLimit(80);

    getSkiJumpingAthleteCareer(competitorId)
      .catch(async (apiErr) => {
        // Client-Fallback direkt über GitHub Pages CDN (CORS *), falls der Worker-Edge-Cache kurz klemmt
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
      ) : null}
    </AppSheet>
  );
}
