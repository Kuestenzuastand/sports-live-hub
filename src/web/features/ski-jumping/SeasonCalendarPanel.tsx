import { useMemo, useState } from "react";
import type { SkiJumpingScheduleItem } from "../../../shared/ski-jumping";
import { IconClock } from "../../components/Icons";

interface Props {
  schedule: SkiJumpingScheduleItem[];
  onOpenCodex?: (codex: string) => void;
}

function formatDateTimeDe(item: SkiJumpingScheduleItem): string {
  const datePart = item.date.split("-").reverse().join(".");
  if (!item.startUtc) return `${datePart} · Zeit folgt`;
  const d = new Date(item.startUtc);
  if (Number.isNaN(d.getTime())) return datePart;
  const timePart = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return `${datePart} · ${timePart} Uhr`;
}

export function SeasonCalendarPanel({ schedule, onOpenCodex }: Props) {
  const [timeFilter, setTimeFilter] = useState<"upcoming" | "all" | "finished">("upcoming");
  const [genderFilter, setGenderFilter] = useState<"all" | "m" | "l">("all");
  const [hideQuali, setHideQuali] = useState<boolean>(false);
  const [onlyMajor, setOnlyMajor] = useState<boolean>(false);
  const [search, setSearch] = useState<string>("");

  const todayStr = new Date().toISOString().slice(0, 10);

  const groupedStations = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = schedule.filter((s) => {
      const isPast = s.hasResults || s.date < todayStr;
      if (timeFilter === "upcoming" && isPast) return false;
      if (timeFilter === "finished" && !isPast) return false;
      if (genderFilter === "m" && s.gender === "l") return false;
      if (genderFilter === "l" && s.gender === "m") return false;
      if (hideQuali && s.isQualification) return false;
      if (onlyMajor && !["WSC", "SFWC", "OWG"].includes(s.category)) return false;
      if (
        q &&
        !s.place.toLowerCase().includes(q) &&
        !s.country.toLowerCase().includes(q) &&
        !s.discipline.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    // Nach Stationen/Wochenenden gruppieren (gleicher Ort innerhalb <= 5 Tagen)
    const groups: Array<{
      key: string;
      place: string;
      country: string;
      category: string;
      startDate: string;
      endDate: string;
      items: SkiJumpingScheduleItem[];
    }> = [];

    for (const item of filtered) {
      const last = groups[groups.length - 1];
      const daysDiff =
        last && last.place === item.place
          ? Math.abs(Date.parse(item.date) - Date.parse(last.endDate)) / 86400_000
          : 99;
      if (last && last.place === item.place && daysDiff <= 5) {
        last.items.push(item);
        if (item.date > last.endDate) last.endDate = item.date;
      } else {
        groups.push({
          key: `${item.place}-${item.date}`,
          place: item.place,
          country: item.country,
          category: item.category,
          startDate: item.date,
          endDate: item.date,
          items: [item],
        });
      }
    }

    if (timeFilter === "finished") {
      groups.reverse();
    }
    return groups;
  }, [schedule, timeFilter, genderFilter, hideQuali, onlyMajor, search, todayStr]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <IconClock size={16} /> Saison-Kalender &amp; FIS-Protokolle
              <span className="pill muted num">{schedule.length} Termine</span>
            </h3>
            <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "2px" }}>
              Nach Weltcup-Stationen gruppiert · Direktlinks zu Live-Ansicht &amp; offiziellen FIS-Ergebnis-/PDF-Seiten
            </div>
          </div>
          <div style={{ display: "flex", gap: "0.28rem" }}>
            {[
              { id: "upcoming", label: "Kommend" },
              { id: "finished", label: "Beendet" },
              { id: "all", label: "Alle" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={`btn ${timeFilter === t.id ? "primary" : ""}`}
                style={{ padding: "0.24rem 0.55rem", fontSize: "0.73rem" }}
                onClick={() => setTimeFilter(t.id as typeof timeFilter)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
          <input
            type="text"
            placeholder="Station suchen (z.B. Engelberg, Innsbruck, Planica)…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: "1 1 190px", minWidth: 0 }}
          />
          <div style={{ display: "flex", gap: "0.28rem", flexWrap: "wrap" }}>
            {(
              [
                { id: "all", label: "Alle" },
                { id: "m", label: "Herren" },
                { id: "l", label: "Damen" },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                className={`btn ${genderFilter === g.id ? "active-live" : ""}`}
                style={{ padding: "0.22rem 0.5rem", fontSize: "0.71rem" }}
                onClick={() => setGenderFilter(g.id)}
              >
                {g.label}
              </button>
            ))}
            <button
              type="button"
              className={`btn ${hideQuali ? "active-live" : ""}`}
              style={{ padding: "0.22rem 0.5rem", fontSize: "0.71rem" }}
              onClick={() => setHideQuali((v) => !v)}
            >
              Ohne Quali
            </button>
            <button
              type="button"
              className={`btn ${onlyMajor ? "active-live" : ""}`}
              style={{ padding: "0.22rem 0.5rem", fontSize: "0.71rem" }}
              onClick={() => setOnlyMajor((v) => !v)}
            >
              Nur WM / Olympia
            </button>
          </div>
        </div>
      </div>

      {groupedStations.map((st) => {
        const rangeLabel =
          st.startDate === st.endDate
            ? st.startDate.split("-").reverse().slice(0, 2).join(".")
            : `${st.startDate.split("-").reverse().slice(0, 2).join(".")} – ${st.endDate.split("-").reverse().slice(0, 2).join(".")}`;
        return (
          <div key={st.key} className="panel">
            <div className="panel-header" style={{ marginBottom: "0.55rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                <h4 className="panel-title" style={{ fontSize: "0.98rem" }}>
                  {st.place} {st.country ? `(${st.country})` : ""}
                </h4>
                <span className="pill blue num">{rangeLabel}</span>
                {st.category === "WSC" && <span className="pill purple">Ski-WM</span>}
                {st.category === "OWG" && <span className="pill yellow">Olympia</span>}
                {st.category === "SFWC" && <span className="pill purple">Skiflug-WM</span>}
              </div>
              <span className="muted-text num" style={{ fontSize: "0.72rem" }}>
                {st.items.length} Bewerb{st.items.length === 1 ? "" : "e"}
              </span>
            </div>

            <div className="lb-list">
              {st.items.map((item) => {
                const gText = item.gender === "m" ? "Herren" : item.gender === "l" ? "Damen" : "Mixed";
                const fisResultsUrl = `https://www.fis-ski.com/DB/general/results.html?sectorcode=JP&raceid=${item.raceId}`;
                return (
                  <div key={item.raceId} className="lb-item">
                    <div className="lb-row" style={{ cursor: "default", flexWrap: "wrap", gap: "0.45rem" }}>
                      <div className="lb-identity" style={{ flex: "1 1 220px" }}>
                        <div className="lb-name-line" style={{ fontSize: "0.85rem", whiteSpace: "normal", overflow: "visible" }}>
                          <span className={`pill ${item.gender === "l" ? "purple" : "blue"}`} style={{ fontSize: "0.6rem", flexShrink: 0 }}>
                            {gText}
                          </span>
                          <span>{item.discipline}</span>
                          {item.hasResults && <span className="pill green" style={{ fontSize: "0.58rem", flexShrink: 0 }}>Ergebnis</span>}
                        </div>
                        <div className="lb-sub-line num" style={{ whiteSpace: "normal", flexWrap: "wrap" }}>
                          <span>{formatDateTimeDe(item)}</span>
                          {item.codex && <span>· Codex {item.codex}</span>}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "0.35rem", flexShrink: 0 }}>
                        {item.codex && onOpenCodex && (
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: "0.22rem 0.55rem", fontSize: "0.72rem" }}
                            onClick={() => onOpenCodex(item.codex!)}
                          >
                            Im Hub öffnen
                          </button>
                        )}
                        <a
                          href={fisResultsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn"
                          style={{ padding: "0.22rem 0.55rem", fontSize: "0.72rem", textDecoration: "none" }}
                          title="Offizielle FIS-Ergebnisse & PDF-Protokolle öffnen"
                        >
                          FIS / PDF ↗
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {groupedStations.length === 0 && (
        <div className="panel muted-text center" style={{ padding: "1.6rem" }}>
          Keine Termine für diesen Filter gefunden.
        </div>
      )}
    </div>
  );
}
