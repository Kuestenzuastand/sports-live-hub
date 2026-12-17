import { useEffect, useMemo, useState } from "react";
import type { AthleteCareerProfile, OverallWcEntry } from "../../../shared/ski-jumping";
import { getSkiJumpingAthleteCareer } from "../../lib/api";
import { normalizeAthleteKey } from "./analytics";
import type { JumperMarker } from "./markers";

interface Props {
  markers: Record<string, JumperMarker>;
  menStandings: OverallWcEntry[];
  womenStandings: OverallWcEntry[];
  onOpenCareer: (athlete: { competitorId: string; name: string; nation: string }) => void;
}

export function FavoritesHomePanel({
  markers,
  menStandings,
  womenStandings,
  onOpenCareer,
}: Props) {
  const [careers, setCareers] = useState<Record<string, AthleteCareerProfile>>({});

  const favoriteAthletes = useMemo(() => {
    const allWc = [...menStandings, ...womenStandings];
    const byKey = new Map<string, OverallWcEntry>();
    for (const e of allWc) {
      byKey.set(normalizeAthleteKey(e.name), e);
    }

    const list: Array<{
      name: string;
      nation: string;
      wcRank: number | null;
      wcPoints: number | null;
      competitorId: string | null;
      accent: string;
      isFavorite: boolean;
      label?: string;
    }> = [];

    for (const [key, mk] of Object.entries(markers)) {
      if (!mk.isFavorite && !mk.color) continue;
      const wc = byKey.get(key) ?? byKey.get(normalizeAthleteKey(key));
      const displayName =
        wc?.name ??
        key
          .split(/\s+/)
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ");
      list.push({
        name: displayName,
        nation: wc?.nation ?? "",
        wcRank: wc?.rank ?? null,
        wcPoints: wc?.points ?? null,
        competitorId: wc?.competitorId ?? null,
        accent: mk.color ?? "#f5b82e",
        isFavorite: Boolean(mk.isFavorite),
        label: mk.label,
      });
    }
    return list.slice(0, 6);
  }, [markers, menStandings, womenStandings]);

  useEffect(() => {
    const ids = favoriteAthletes
      .map((a) => a.competitorId)
      .filter((id): id is string => typeof id === "string" && id.length > 0 && !careers[id]);
    if (ids.length === 0) return;

    let cancelled = false;
    Promise.all(
      ids.map((id) =>
        getSkiJumpingAthleteCareer(id)
          .catch(async () => {
            const r = await fetch(
              `https://kuestenzuastand.github.io/fis-skispringen-kalender/athletes/${encodeURIComponent(id)}.json`,
            );
            return r.ok ? ((await r.json()) as AthleteCareerProfile) : null;
          })
          .catch(() => null),
      ),
    ).then((loaded) => {
      if (cancelled) return;
      setCareers((prev) => {
        const next = { ...prev };
        for (const p of loaded) {
          if (p) next[p.competitorId] = p;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [favoriteAthletes, careers]);

  if (favoriteAthletes.length === 0) return null;

  return (
    <div className="panel" style={{ marginBottom: "0.75rem" }}>
      <div className="panel-header" style={{ marginBottom: "0.55rem" }}>
        <h3 className="panel-title">
          <span style={{ color: "#f5b82e" }}>★</span> Meine Favoriten · Formkurve
        </h3>
        <span className="pill muted num">{favoriteAthletes.length} markiert</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(235px, 1fr))", gap: "0.5rem" }}>
        {favoriteAthletes.map((ath) => {
          const prof = ath.competitorId ? careers[ath.competitorId] : null;
          const last5 = (prof?.results ?? [])
            .filter((r) => !r.isQualification && !r.isTeam && r.position !== null)
            .slice(0, 5);
          return (
            <button
              key={ath.name}
              type="button"
              onClick={() => {
                if (ath.competitorId) {
                  onOpenCareer({ competitorId: ath.competitorId, name: ath.name, nation: ath.nation });
                }
              }}
              style={{
                textAlign: "left",
                background: "var(--bg-elev)",
                border: "1px solid var(--border)",
                borderLeft: `3px solid ${ath.accent}`,
                borderRadius: "9px",
                padding: "0.58rem 0.7rem",
                color: "var(--text)",
                cursor: ath.competitorId ? "pointer" : "default",
                display: "flex",
                flexDirection: "column",
                gap: "0.35rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem" }}>
                <strong style={{ fontSize: "0.86rem" }}>{ath.name}</strong>
                {ath.wcRank !== null && (
                  <span className="pill blue num" style={{ fontSize: "0.62rem" }}>
                    WC #{ath.wcRank} · {ath.wcPoints}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.28rem", flexWrap: "wrap" }}>
                <span className="muted-text" style={{ fontSize: "0.68rem" }}>Letzte 5:</span>
                {last5.length > 0 ? (
                  last5.map((r) => {
                    const col =
                      r.position === 1
                        ? "#fbbf24"
                        : r.position === 2
                          ? "#e2e8f0"
                          : r.position === 3
                            ? "#fb923c"
                            : (r.position ?? 99) <= 10
                              ? "#38bdf8"
                              : "var(--muted)";
                    return (
                      <span
                        key={r.raceId}
                        title={`${r.place} (${r.date}): ${r.position}.`}
                        className="num"
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: 800,
                          padding: "1px 5px",
                          borderRadius: "4px",
                          background: "rgba(255,255,255,0.06)",
                          color: col,
                        }}
                      >
                        {r.position}.
                      </span>
                    );
                  })
                ) : (
                  <span className="muted-text" style={{ fontSize: "0.68rem" }}>—</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
