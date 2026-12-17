import { useEffect, useMemo, useState } from "react";
import type { ChampionshipMedalsPayload } from "../../../shared/ski-jumping";
import { IconTrophy } from "../../components/Icons";
import { getChampionshipMedals } from "../../lib/api";

interface Props {
  onOpenCareer?: (athlete: { competitorId: string; name: string; nation: string }) => void;
}

export function MedalsArchivePanel({ onOpenCareer }: Props) {
  const [payload, setPayload] = useState<ChampionshipMedalsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [catFilter, setCatFilter] = useState<"ALL" | "OWG" | "WSC" | "SFWC">("ALL");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getChampionshipMedals()
      .catch(async () => {
        const r = await fetch("https://kuestenzuastand.github.io/fis-skispringen-kalender/medals.json");
        if (!r.ok) throw new Error("Medaillen-Archiv nicht erreichbar");
        return (await r.json()) as ChampionshipMedalsPayload;
      })
      .then((res) => {
        if (!cancelled) setPayload(res);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredEvents = useMemo(() => {
    const list = payload?.events ?? [];
    if (catFilter === "ALL") return list;
    return list.filter((e) => e.categoryCode === catFilter);
  }, [payload, catFilter]);

  const nationTable = useMemo(() => {
    const map = new Map<string, { nation: string; gold: number; silver: number; bronze: number; total: number }>();
    for (const ev of filteredEvents) {
      for (const slot of ["gold", "silver", "bronze"] as const) {
        const nats = new Set(ev[slot].map((m) => m.nation).filter(Boolean));
        for (const nat of nats) {
          const row = map.get(nat) ?? { nation: nat, gold: 0, silver: 0, bronze: 0, total: 0 };
          row[slot] += 1;
          row.total += 1;
          map.set(nat, row);
        }
      }
    }
    return [...map.values()].sort(
      (a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || a.nation.localeCompare(b.nation),
    );
  }, [filteredEvents]);

  if (loading) {
    return <div className="panel muted-text">Lade WM-, Skiflug-WM- &amp; Olympia-Medaillen…</div>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <IconTrophy size={16} /> WM, Skiflug-WM &amp; Olympia
              <span className="pill muted num">{filteredEvents.length} Bewerbe</span>
            </h3>
            <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "2px" }}>
              Medaillengewinner &amp; Nationenspiegel der aktiven Weltcup-Athleten über alle Großereignisse
            </div>
          </div>
          <div style={{ display: "flex", gap: "0.28rem", flexWrap: "wrap" }}>
            {(
              [
                { id: "ALL", label: "Alle" },
                { id: "OWG", label: "Olympia" },
                { id: "WSC", label: "Ski-WM" },
                { id: "SFWC", label: "Skiflug-WM" },
              ] as const
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                className={`btn ${catFilter === c.id ? "primary" : ""}`}
                style={{ padding: "0.24rem 0.52rem", fontSize: "0.72rem" }}
                onClick={() => setCatFilter(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {/* Nationen-Medaillenspiegel */}
        {nationTable.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Nation</th>
                  <th className="right" style={{ color: "#fbbf24" }}>Gold</th>
                  <th className="right" style={{ color: "#e2e8f0" }}>Silber</th>
                  <th className="right" style={{ color: "#fb923c" }}>Bronze</th>
                  <th className="right">Gesamt</th>
                </tr>
              </thead>
              <tbody>
                {nationTable.map((row, idx) => (
                  <tr key={row.nation}>
                    <td className="num muted-text">{idx + 1}</td>
                    <td style={{ fontWeight: 700 }}>{row.nation}</td>
                    <td className="right num" style={{ color: "#fbbf24", fontWeight: 800 }}>{row.gold}</td>
                    <td className="right num" style={{ color: "#e2e8f0", fontWeight: 700 }}>{row.silver}</td>
                    <td className="right num" style={{ color: "#fb923c", fontWeight: 700 }}>{row.bronze}</td>
                    <td className="right num" style={{ fontWeight: 800 }}>{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h4 className="panel-title">Großereignis-Podeste</h4>
        </div>
        <div className="lb-list">
          {filteredEvents.slice(0, 50).map((ev) => (
            <div key={ev.raceId} className="lb-item" style={{ padding: "0.65rem 0.78rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.45rem" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                  <span className={`pill ${ev.categoryCode === "OWG" ? "yellow" : "purple"}`} style={{ fontSize: "0.62rem" }}>
                    {ev.categoryLabel}
                  </span>
                  <strong style={{ fontSize: "0.86rem" }}>
                    {ev.place} ({ev.country}) · {ev.discipline}
                  </strong>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span className="num muted-text" style={{ fontSize: "0.72rem" }}>
                    {ev.date.split("-").reverse().join(".")}
                  </span>
                  {ev.fisUrl && (
                    <a href={ev.fisUrl} target="_blank" rel="noreferrer" className="btn" style={{ padding: "0.15rem 0.42rem", fontSize: "0.68rem", textDecoration: "none" }}>
                      FIS ↗
                    </a>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", fontSize: "0.78rem" }}>
                {(
                  [
                    { label: "1. Gold", color: "#fbbf24", items: ev.gold },
                    { label: "2. Silber", color: "#e2e8f0", items: ev.silver },
                    { label: "3. Bronze", color: "#fb923c", items: ev.bronze },
                  ] as const
                ).map((slot) =>
                  slot.items.length > 0 ? (
                    <div key={slot.label} style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                      <span className="num" style={{ minWidth: "56px", fontWeight: 800, color: slot.color }}>
                        {slot.label}
                      </span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem" }}>
                        {slot.items.map((ath) => (
                          <button
                            key={ath.competitorId}
                            type="button"
                            className="btn"
                            style={{ padding: "0.14rem 0.45rem", fontSize: "0.73rem" }}
                            onClick={() => onOpenCareer?.(ath)}
                          >
                            <strong>{ath.name}</strong>{" "}
                            <span className="muted-text num">{ath.nation}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null,
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
