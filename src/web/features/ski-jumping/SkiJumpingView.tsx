import { useCallback, useEffect, useMemo, useState } from "react";
import {
  SKI_JUMPING_HILLS,
  matchHillProfile,
} from "../../../shared/hills";
import type {
  SkiJumpingEventsPayload,
  SkiJumpingLivePayload,
} from "../../../shared/ski-jumping";
import { LiveStatusBar, type LiveDataMode } from "../../components/LiveStatusBar";
import { getSkiJumpingEvents, getSkiJumpingLive } from "../../lib/api";
import { HillWindVisualizer } from "./HillWindVisualizer";

function fmtNum(v: number | null, digits = 1, plus = false): string {
  if (v === null || !Number.isFinite(v)) return "—";
  const sign = plus && v > 0 ? "+" : "";
  return `${sign}${v.toFixed(digits)}`;
}

export function SkiJumpingView() {
  const [eventsMeta, setEventsMeta] = useState<SkiJumpingEventsPayload | null>(null);
  const [codex, setCodex] = useState<string>("0017");
  const [data, setData] = useState<SkiJumpingLivePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [favNations, setFavNations] = useState<string[]>(["AUT", "GER"]);
  const [subTab, setSubTab] = useState<"live" | "gwc">("live");
  const [hillOverrideId, setHillOverrideId] = useState<string>("auto");

  // Event-Liste & Gesamtweltcup laden – falls gerade ein Springen LIVE ist, automatisch auswählen!
  useEffect(() => {
    getSkiJumpingEvents()
      .then((res) => {
        setEventsMeta(res);
        const livePreset = res.presets.find((p) => p.status === "live");
        if (livePreset) {
          setCodex(livePreset.codex);
        }
      })
      .catch(() => {
        // Fallback ignorieren
      });
  }, []);

  const selectedPreset = useMemo(
    () => eventsMeta?.presets.find((p) => p.codex === codex) ?? null,
    [eventsMeta, codex],
  );

  const loadLive = useCallback(async () => {
    setIsFetching(true);
    setError(null);
    try {
      const payload = await getSkiJumpingLive(codex);
      setData(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
      setIsFetching(false);
    }
  }, [codex]);

  // Initialer Abruf bei Wettkampfwechsel
  useEffect(() => {
    setLoading(true);
    loadLive();
  }, [loadLive]);

  // Echten Live-Modus bestimmen:
  // - "live": FIS meldet laufendes Springen -> automatischer Live-Pull alle 3 Sekunden!
  // - "standby": Anstehendes Event ohne beendete Ergebnisse -> prüft alle 15 Sekunden auf Live-Start
  // - "archive": Beendeter Wettkampf -> kein unnötiger Hintergrund-Abruf
  const liveMode: LiveDataMode = useMemo(() => {
    if (data?.isLiveActive) return "live";
    if (selectedPreset?.status === "upcoming") return "standby";
    if (data && data.standings.length === 0) return "standby";
    return "archive";
  }, [data, selectedPreset]);

  const pollIntervalSec = liveMode === "live" ? 3 : liveMode === "standby" ? 15 : null;

  useEffect(() => {
    if (!pollIntervalSec) return;
    const id = window.setInterval(() => {
      loadLive();
    }, pollIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [pollIntervalSec, loadLive]);

  const activeHill = useMemo(() => {
    if (hillOverrideId !== "auto") {
      const found = SKI_JUMPING_HILLS.find((h) => h.id === hillOverrideId);
      if (found) return found;
    }
    return matchHillProfile(
      data?.eventPlace ?? selectedPreset?.place ?? "",
      data?.hillSize ?? selectedPreset?.hillSize,
      data?.kPoint ?? selectedPreset?.kPoint,
    );
  }, [hillOverrideId, data?.eventPlace, data?.hillSize, data?.kPoint, selectedPreset]);

  const toggleNation = (nat: string) => {
    setFavNations((prev) =>
      prev.includes(nat) ? prev.filter((n) => n !== nat) : [...prev, nat],
    );
  };

  return (
    <div>
      {/* Klare Live-Daten-Statusleiste */}
      <LiveStatusBar
        mode={liveMode}
        isFetching={isFetching}
        lastUpdatedIso={data?.fetchedAt ?? null}
        pollIntervalSec={pollIntervalSec}
        sourceLabel={`FIS Live-Timing (${data?.eventPlace ?? selectedPreset?.place ?? "FIS"})`}
        detailText={
          liveMode === "live"
            ? "Daten werden laufend in Echtzeit von FIS gezogen"
            : liveMode === "standby"
              ? "Schaltet automatisch auf LIVE, sobald das Springen startet"
              : selectedPreset?.date
                ? `Wettkampf vom ${selectedPreset.date}`
                : "Abgeschlossener Wettkampf"
        }
        onRefresh={loadLive}
      />

      {/* Schlanke Wettkampf- & Schanzen-Auswahl */}
      <div className="controls-bar">
        <label style={{ fontSize: "0.8rem", color: "var(--muted)", fontWeight: 600 }}>
          Wettkampf:
        </label>
        <select
          value={codex}
          onChange={(e) => {
            setCodex(e.target.value);
            setHillOverrideId("auto");
          }}
        >
          {(eventsMeta?.presets ?? [
            { codex: "0017", label: "Wisla – Damen Einzel HS134", status: "finished" },
            { codex: "0010", label: "Titisee-Neustadt – Herren Einzel (Sa 12.12.)", status: "upcoming" },
          ]).map((p) => (
            <option key={p.codex} value={p.codex}>
              {p.status === "live" ? "🔴 LIVE: " : p.status === "upcoming" ? "⏳ " : "📦 "}
              {p.label}
            </option>
          ))}
        </select>

        <select
          value={hillOverrideId}
          onChange={(e) => setHillOverrideId(e.target.value)}
          title="Schanzen-Ansicht"
          style={{ marginLeft: "auto" }}
        >
          <option value="auto">🏔️ Schanze: Automatisch ({activeHill.place})</option>
          {SKI_JUMPING_HILLS.map((h) => (
            <option key={h.id} value={h.id}>
              {h.place} – {h.hillName} (HS{h.hillSize})
            </option>
          ))}
        </select>
      </div>

      {/* Sub-Tabs */}
      <div className="sub-tabs">
        <button
          className={`sub-tab ${subTab === "live" ? "active" : ""}`}
          onClick={() => setSubTab("live")}
        >
          🏔️ Schanze &amp; Sprung-Telemetrie
        </button>
        <button
          className={`sub-tab ${subTab === "gwc" ? "active" : ""}`}
          onClick={() => setSubTab("gwc")}
        >
          🏆 Gesamtweltcup Top 10 (Herren &amp; Damen)
        </button>
      </div>

      {error && <div className="err-banner">Fehler beim Laden von FIS Live: {error}</div>}

      {subTab === "gwc" ? (
        <div className="grid-2">
          <div className="panel">
            <div className="panel-header">
              <h3 className="panel-title">🏆 Gesamtweltcup Herren</h3>
              <span className="pill muted">FIS Weltcup 2026/27</span>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="right">#</th>
                    <th>Athlet</th>
                    <th>Nation</th>
                    <th className="right">Punkte</th>
                  </tr>
                </thead>
                <tbody>
                  {(eventsMeta?.overallWc.men ?? []).map((row) => (
                    <tr
                      key={row.rank}
                      className={favNations.includes(row.nation) ? "row-highlight" : ""}
                    >
                      <td className="right num">{row.rank}.</td>
                      <td>
                        <strong>{row.name}</strong>
                      </td>
                      <td className="num">{row.nation}</td>
                      <td className="right num">
                        <strong>{row.points}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <h3 className="panel-title">🏆 Gesamtweltcup Damen</h3>
              <span className="pill muted">FIS Weltcup 2026/27</span>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="right">#</th>
                    <th>Athletin</th>
                    <th>Nation</th>
                    <th className="right">Punkte</th>
                  </tr>
                </thead>
                <tbody>
                  {(eventsMeta?.overallWc.women ?? []).map((row) => (
                    <tr
                      key={row.rank}
                      className={favNations.includes(row.nation) ? "row-highlight" : ""}
                    >
                      <td className="right num">{row.rank}.</td>
                      <td>
                        <strong>{row.name}</strong>
                      </td>
                      <td className="num">{row.nation}</td>
                      <td className="right num">
                        <strong>{row.points}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : loading && !data ? (
        <div className="panel muted-text">Lade FIS-Daten…</div>
      ) : data ? (
        <>
          {/* Obere Sektion: Links Schanze & Windmesser, Rechts Aktueller & Nächster Springer */}
          <div className="grid-sj-top">
            <HillWindVisualizer data={data} hill={activeHill} />

            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {/* Aktueller Springer + Startampel */}
              <div className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">
                    {data.isLiveActive ? "🎯 Aktuell auf dem Balken" : "🏅 Führende(r) / Referenz"}
                  </h3>
                  <div className="traffic-light" title="Startfreigabe-Ampel">
                    <span className={`lamp red ${data.currentJumper?.light === "red" ? "on" : ""}`} />
                    <span className={`lamp yellow ${data.currentJumper?.light === "yellow" ? "on" : ""}`} />
                    <span className={`lamp green ${data.currentJumper?.light === "green" ? "on" : ""}`} />
                  </div>
                </div>

                {data.currentJumper ? (
                  <>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "0.75rem",
                        marginBottom: "0.75rem",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "1.25rem", fontWeight: 800 }}>
                          {data.currentJumper.name}
                        </div>
                        <div className="muted-text" style={{ fontSize: "0.82rem" }}>
                          Bib #{data.currentJumper.bib ?? "—"} ·{" "}
                          <strong>{data.currentJumper.nation || "—"}</strong>
                          {data.currentJumper.currentRank ? ` · Platz ${data.currentJumper.currentRank}` : ""}
                        </div>
                      </div>
                      <span
                        className={`pill ${
                          data.currentJumper.light === "green"
                            ? "green"
                            : data.currentJumper.light === "red"
                              ? "red"
                              : data.currentJumper.light === "yellow"
                                ? "yellow"
                                : "muted"
                        }`}
                      >
                        {data.currentJumper.light === "green"
                          ? "START FREI"
                          : data.currentJumper.light === "red"
                            ? "WINDPAUSE"
                            : data.currentJumper.light === "yellow"
                              ? "BEREIT"
                              : "BEENDET"}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: "0.82rem",
                        color: "#cbd5e1",
                        background: "var(--bg-elev)",
                        padding: "0.5rem 0.7rem",
                        borderRadius: "8px",
                        border: "1px solid var(--border)",
                        marginBottom: "0.75rem",
                      }}
                    >
                      {data.currentJumper.statusText}
                    </div>

                    <div className="kpi-strip">
                      <div className="kpi-box">
                        <div className="kpi-label">{data.isLiveActive ? "To Beat" : "Weite"}</div>
                        <div className="kpi-val num" style={{ color: "#86efac" }}>
                          {data.currentJumper.toBeatMeters !== null
                            ? `${data.currentJumper.toBeatMeters.toFixed(1)} m`
                            : "—"}
                        </div>
                      </div>
                      <div className="kpi-box">
                        <div className="kpi-label">Gate</div>
                        <div className="kpi-val num">{data.currentJumper.gate ?? "—"}</div>
                      </div>
                      <div className="kpi-box">
                        <div className="kpi-label">Wind-Comp</div>
                        <div
                          className="kpi-val num"
                          style={{
                            color:
                              (data.currentJumper.windComp ?? 0) >= 0 ? "#fca5a5" : "#86efac",
                          }}
                        >
                          {fmtNum(data.currentJumper.windComp, 1, true)}
                        </div>
                      </div>
                      <div className="kpi-box">
                        <div className="kpi-label">Anlauf</div>
                        <div className="kpi-val num">
                          {data.currentJumper.speedKmh !== null
                            ? `${data.currentJumper.speedKmh.toFixed(1)}`
                            : "—"}
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="muted-text" style={{ fontSize: "0.85rem" }}>
                    Wettkampf hat noch nicht begonnen – sobald die FIS die Startliste und das Live-Signal freigibt, erscheinen hier automatisch Springer, Gate, Ampel &amp; Wind.
                  </div>
                )}
              </div>

              {/* Als Nächstes */}
              <div className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">⏭️ Als Nächstes (Startreihenfolge)</h3>
                </div>
                {data.nextJumpers.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                    {data.nextJumpers.map((nj, i) => (
                      <div
                        key={`${nj.bib}-${i}`}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "0.48rem 0.7rem",
                          background: "var(--bg-elev)",
                          border: `1px solid ${
                            favNations.includes(nj.nation) ? "rgba(56,189,248,0.5)" : "var(--border)"
                          }`,
                          borderRadius: "8px",
                          fontSize: "0.85rem",
                        }}
                      >
                        <span>
                          <span className="num muted-text" style={{ marginRight: "0.5rem" }}>
                            #{nj.bib}
                          </span>
                          <strong>{nj.name}</strong>
                        </span>
                        <span className="pill muted num">{nj.nation}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="muted-text" style={{ fontSize: "0.84rem" }}>
                    {liveMode === "standby"
                      ? "Startliste wird automatisch angezeigt, sobald sie von der FIS freigegeben wird."
                      : "Wettkampf abgeschlossen – keine weiteren Starter."}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Rangliste mit vollständiger Sprung-Telemetrie */}
          <div className="panel">
            <div className="panel-header">
              <h3 className="panel-title">
                📊 Sprung-Telemetrie &amp; Rangliste ({data.standings.length} Athleten)
              </h3>
              <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
                <span className="muted-text" style={{ fontSize: "0.76rem" }}>
                  Hervorheben:
                </span>
                {["AUT", "GER", "SLO", "NOR", "JPN", "POL"].map((nat) => (
                  <button
                    key={nat}
                    className={`btn ${favNations.includes(nat) ? "active-live" : ""}`}
                    style={{ padding: "0.22rem 0.5rem", fontSize: "0.74rem" }}
                    onClick={() => toggleNation(nat)}
                  >
                    {nat}
                  </button>
                ))}
              </div>
            </div>

            <div className="table-wrap" style={{ maxHeight: "480px" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="right">Rk</th>
                    <th className="right">Bib</th>
                    <th>Name</th>
                    <th>NSA</th>
                    <th className="right">R1 (m)</th>
                    <th className="right">R2 (m)</th>
                    <th className="right">Speed</th>
                    <th className="right">Wind</th>
                    <th className="right">W-Comp</th>
                    <th className="right">Gate</th>
                    <th className="right">G-Comp</th>
                    <th className="right">Noten</th>
                    <th className="right">Gesamt</th>
                    <th className="right">Diff</th>
                  </tr>
                </thead>
                <tbody>
                  {data.standings.map((r) => {
                    const isFav = favNations.includes(r.nation);
                    const windCol =
                      r.windMs === null
                        ? "var(--muted)"
                        : r.windMs > 0.1
                          ? "#86efac"
                          : r.windMs < -0.1
                            ? "#fca5a5"
                            : "var(--muted)";
                    return (
                      <tr key={`${r.bib}-${r.name}`} className={isFav ? "row-highlight" : ""}>
                        <td className="right num">
                          <strong>{r.rank ?? "—"}</strong>
                        </td>
                        <td className="right num muted-text">{r.bib}</td>
                        <td>
                          <strong>{r.name}</strong>
                        </td>
                        <td className="num">{r.nation}</td>
                        <td className="right num">{fmtNum(r.r1Dist, 1)}</td>
                        <td className="right num">{fmtNum(r.r2Dist, 1)}</td>
                        <td className="right num">{fmtNum(r.speedKmh, 1)}</td>
                        <td className="right num" style={{ color: windCol }}>
                          {fmtNum(r.windMs, 2, true)}
                        </td>
                        <td className="right num">{fmtNum(r.windComp, 1, true)}</td>
                        <td className="right num">{r.gate ?? "—"}</td>
                        <td className="right num">{fmtNum(r.gateComp, 1, true)}</td>
                        <td className="right num">{fmtNum(r.judgePts, 1)}</td>
                        <td className="right num">
                          <strong>{fmtNum(r.totalPts, 1)}</strong>
                        </td>
                        <td className="right num muted-text">{fmtNum(r.diff, 1)}</td>
                      </tr>
                    );
                  })}
                  {data.standings.length === 0 && (
                    <tr>
                      <td colSpan={14} className="center muted-text" style={{ padding: "1.4rem" }}>
                        Für dieses Springen liegen noch keine Live-Sprungdaten vor – die App prüft automatisch alle 15 Sekunden auf den Start.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
