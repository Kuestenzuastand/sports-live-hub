import { useCallback, useEffect, useMemo, useState } from "react";
import type { OverallWcEntry, SkiJumpingPresetEvent } from "../../../shared/ski-jumping";
import type { SportId } from "../../../shared/sports";
import {
  computeTippspielLeaderboard,
  normalizeTipName,
  scoreTippspielPick,
  type TippspielStatePayload,
} from "../../../shared/tippspiel";
import { IconRefresh, IconTrophy } from "../../components/Icons";
import {
  deleteTippspielPick,
  getSkiJumpingLive,
  getTippspielState,
  submitTippspielPick,
  submitTippspielResult,
} from "../../lib/api";

interface Props {
  sportContext: SportId;
  skiPresets?: SkiJumpingPresetEvent[];
  menStandings?: OverallWcEntry[];
  womenStandings?: OverallWcEntry[];
}

const F1_DRIVERS_SUGGESTIONS = [
  "Max Verstappen",
  "Lando Norris",
  "Charles Leclerc",
  "Oscar Piastri",
  "Lewis Hamilton",
  "George Russell",
  "Kimi Antonelli",
  "Carlos Sainz",
  "Fernando Alonso",
  "Alex Albon",
  "Pierre Gasly",
  "Nico Hülkenberg",
  "Yuki Tsunoda",
  "Liam Lawson",
  "Esteban Ocon",
  "Oliver Bearman",
  "Isack Hadjar",
  "Gabriel Bortoleto",
  "Lance Stroll",
  "Franco Colapinto",
];

const PLAYER_STORAGE_KEY = "slh_tippspiel_player_v1";

export function TippspielPanel({
  sportContext,
  skiPresets = [],
  menStandings = [],
  womenStandings = [],
}: Props) {
  const [state, setState] = useState<TippspielStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [boardFilter, setBoardFilter] = useState<"all" | SportId>("all");
  const [pickSport, setPickSport] = useState<SportId>(sportContext);
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return window.localStorage.getItem(PLAYER_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });

  const skiEventChoices = useMemo(() => {
    const nonQuali = skiPresets.filter((p) => !p.isQualification);
    return (nonQuali.length > 0 ? nonQuali : skiPresets).slice(0, 24);
  }, [skiPresets]);

  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [customEventLabel, setCustomEventLabel] = useState<string>("");
  const [p1, setP1] = useState<string>("");
  const [p2, setP2] = useState<string>("");
  const [p3, setP3] = useState<string>("");

  // Manuelle Ergebnis-Eingabe
  const [showManualResult, setShowManualResult] = useState(false);
  const [resP1, setResP1] = useState("");
  const [resP2, setResP2] = useState("");
  const [resP3, setResP3] = useState("");

  useEffect(() => {
    if (pickSport === "ski-jumping" && skiEventChoices.length > 0) {
      const preferred =
        skiEventChoices.find((e) => e.status === "upcoming" || e.status === "live") ?? skiEventChoices[0];
      setSelectedEventId((prev) =>
        prev && skiEventChoices.some((e) => `jp-${e.codex}` === prev) ? prev : `jp-${preferred.codex}`,
      );
    } else if (pickSport === "formula1") {
      setSelectedEventId("f1-custom");
    }
  }, [pickSport, skiEventChoices]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getTippspielState();
      setState(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const activeSkiPreset = useMemo(() => {
    if (pickSport !== "ski-jumping") return null;
    const codex = selectedEventId.replace(/^jp-/, "");
    return skiPresets.find((p) => p.codex === codex) ?? null;
  }, [pickSport, selectedEventId, skiPresets]);

  const candidateNames = useMemo(() => {
    if (pickSport === "formula1") return F1_DRIVERS_SUGGESTIONS;
    if (activeSkiPreset?.gender === "l") {
      return womenStandings.map((s) => s.name);
    }
    return menStandings.map((s) => s.name);
  }, [pickSport, activeSkiPreset, menStandings, womenStandings]);

  const resolvedEventId =
    pickSport === "ski-jumping"
      ? selectedEventId
      : `f1-${normalizeTipName(customEventLabel || "next-gp").replace(/\s+/g, "-")}`;
  const resolvedEventLabel =
    pickSport === "ski-jumping"
      ? activeSkiPreset?.label ?? selectedEventId
      : customEventLabel.trim() || "Formel 1 Grand Prix";
  const resolvedEventDate =
    pickSport === "ski-jumping"
      ? activeSkiPreset?.date ?? new Date().toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  const resolvedLockUtc = pickSport === "ski-jumping" ? activeSkiPreset?.startUtc ?? null : null;

  const leaderboard = useMemo(
    () => computeTippspielLeaderboard(state?.picks ?? [], state?.results ?? [], boardFilter),
    [state, boardFilter],
  );

  const picksForSelectedEvent = useMemo(
    () => (state?.picks ?? []).filter((pk) => pk.eventId === resolvedEventId),
    [state, resolvedEventId],
  );

  const resultForSelectedEvent = useMemo(
    () => (state?.results ?? []).find((r) => r.eventId === resolvedEventId) ?? null,
    [state, resolvedEventId],
  );

  // Eigenen bestehenden Tipp vorbelegen
  useEffect(() => {
    const key = normalizeTipName(playerName);
    if (!key) return;
    const mine = picksForSelectedEvent.find((pk) => normalizeTipName(pk.playerName) === key);
    if (mine) {
      setP1(mine.p1);
      setP2(mine.p2);
      setP3(mine.p3);
    }
  }, [resolvedEventId, playerName, picksForSelectedEvent]);

  const handleSavePick = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const cleanPlayer = playerName.trim();
    if (!cleanPlayer) {
      setError("Bitte zuerst deinen Spitznamen eingeben.");
      return;
    }
    try {
      window.localStorage.setItem(PLAYER_STORAGE_KEY, cleanPlayer);
    } catch {
      // Ignore
    }
    setSaving(true);
    try {
      const updated = await submitTippspielPick({
        eventId: resolvedEventId,
        sport: pickSport,
        eventLabel: resolvedEventLabel,
        eventDate: resolvedEventDate,
        lockUtc: resolvedLockUtc,
        playerName: cleanPlayer,
        p1: p1.trim(),
        p2: p2.trim(),
        p3: p3.trim(),
      });
      setState(updated);
      setNotice(`Tipp von ${cleanPlayer} für "${resolvedEventLabel}" gespeichert!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAutoSyncFisResult = async () => {
    if (!activeSkiPreset) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const live = await getSkiJumpingLive(activeSkiPreset.codex);
      const top3 = live.standings
        .filter((s) => s.rank !== null && s.rank >= 1 && s.rank <= 3)
        .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
      if (top3.length < 3 || live.isLiveActive) {
        throw new Error(
          live.isLiveActive
            ? "Bewerb läuft noch – Auswertung erst nach dem Finale möglich."
            : "Noch kein vollständiges offizielles Top-3-Ergebnis gefunden.",
        );
      }
      const updated = await submitTippspielResult({
        eventId: `jp-${activeSkiPreset.codex}`,
        sport: "ski-jumping",
        eventLabel: activeSkiPreset.label,
        eventDate: activeSkiPreset.date,
        p1: top3[0].name,
        p2: top3[1].name,
        p3: top3[2].name,
        source: "auto",
      });
      setState(updated);
      setNotice(`Ausgewertet: 1. ${top3[0].name}, 2. ${top3[1].name}, 3. ${top3[2].name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleManualResult = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await submitTippspielResult({
        eventId: resolvedEventId,
        sport: pickSport,
        eventLabel: resolvedEventLabel,
        eventDate: resolvedEventDate,
        p1: resP1.trim(),
        p2: resP2.trim(),
        p3: resP3.trim(),
        source: "manual",
      });
      setState(updated);
      setShowManualResult(false);
      setNotice("Offizielles Podest gespeichert und Punkte berechnet!");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePick = async (eventId: string, name: string) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await deleteTippspielPick(eventId, name);
      setState(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const datalistId = `tippspiel-candidates-${pickSport}`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
      {/* 1. FREUNDE-RANGLISTE */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <IconTrophy size={16} /> Freunde-Tippspiel · Rangliste
            </h3>
            <div className="muted-text" style={{ fontSize: "0.73rem", marginTop: "2px" }}>
              Exakter Platz <strong style={{ color: "#fbbf24" }}>+5</strong> · Podestplatz{" "}
              <strong style={{ color: "#38bdf8" }}>+2</strong> · Perfektes Podest{" "}
              <strong style={{ color: "#4ce8a1" }}>+3 Bonus</strong> (max. 18 Pkt)
            </div>
          </div>
          <div style={{ display: "flex", gap: "0.3rem", alignItems: "center" }}>
            {(
              [
                { id: "all", label: "Gesamt" },
                { id: "ski-jumping", label: "Ski" },
                { id: "formula1", label: "F1" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`btn ${boardFilter === f.id ? "primary" : ""}`}
                style={{ padding: "0.24rem 0.52rem", fontSize: "0.72rem" }}
                onClick={() => setBoardFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
            <button type="button" className="icon-btn" onClick={refresh} disabled={loading} aria-label="Aktualisieren">
              <IconRefresh size={14} />
            </button>
          </div>
        </div>

        {leaderboard.length > 0 ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Spieler</th>
                  <th className="right">Punkte</th>
                  <th className="right">Exakt</th>
                  <th className="right">Podest</th>
                  <th className="right">Perfekt</th>
                  <th className="right">Tipps</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((row) => (
                  <tr key={row.playerName}>
                    <td className="num" style={{ fontWeight: 800, color: row.rank === 1 ? "#fbbf24" : undefined }}>
                      {row.rank}.
                    </td>
                    <td style={{ fontWeight: 700 }}>{row.playerName}</td>
                    <td className="right num" style={{ fontWeight: 900, fontSize: "0.95rem", color: "#00d4ff" }}>
                      {row.totalPoints}
                    </td>
                    <td className="right num">{row.exactHits}</td>
                    <td className="right num">{row.podiumHits}</td>
                    <td className="right num" style={{ color: row.perfectPodiums > 0 ? "#4ce8a1" : "var(--muted)" }}>
                      {row.perfectPodiums}
                    </td>
                    <td className="right num muted-text">
                      {row.scoredEvents}/{row.totalPicks}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="muted-text center" style={{ padding: "1.1rem", fontSize: "0.82rem" }}>
            Noch keine Tipps eingetragen – gib unten direkt deinen ersten Podest-Tipp ab!
          </div>
        )}
      </div>

      {error && <div className="err-banner">{error}</div>}
      {notice && (
        <div className="alert-toast" style={{ marginBottom: 0, borderLeftColor: "var(--green)" }}>
          <span>{notice}</span>
        </div>
      )}

      {/* 2. TIPP ABGEBEN + EVENT-TIPPS */}
      <div className="grid-2">
        <form className="panel" onSubmit={handleSavePick} style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <h4 className="panel-title">Podest tippen (Top 3)</h4>
            <div style={{ display: "flex", gap: "0.28rem" }}>
              <button
                type="button"
                className={`btn ${pickSport === "ski-jumping" ? "primary" : ""}`}
                style={{ padding: "0.2rem 0.5rem", fontSize: "0.71rem" }}
                onClick={() => setPickSport("ski-jumping")}
              >
                Skispringen
              </button>
              <button
                type="button"
                className={`btn ${pickSport === "formula1" ? "primary" : ""}`}
                style={{ padding: "0.2rem 0.5rem", fontSize: "0.71rem" }}
                onClick={() => setPickSport("formula1")}
              >
                Formel 1
              </button>
            </div>
          </div>

          <div>
            <div className="kpi-label" style={{ marginBottom: "0.25rem" }}>Dein Name (Spitzname)</div>
            <input
              type="text"
              placeholder="z. B. Michi, Sarah, Lukas…"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={32}
              style={{ width: "100%" }}
              required
            />
          </div>

          <div>
            <div className="kpi-label" style={{ marginBottom: "0.25rem" }}>Bewerb / Rennen</div>
            {pickSport === "ski-jumping" ? (
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                style={{ width: "100%" }}
              >
                {skiEventChoices.map((ev) => (
                  <option key={ev.codex} value={`jp-${ev.codex}`}>
                    {ev.status === "live" ? "[LIVE] " : ev.status === "finished" ? "[Beendet] " : ""}
                    {ev.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                placeholder="z. B. Großer Preis von Australien 2027"
                value={customEventLabel}
                onChange={(e) => setCustomEventLabel(e.target.value)}
                style={{ width: "100%" }}
                required
              />
            )}
          </div>

          <datalist id={datalistId}>
            {candidateNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>

          <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "0.45rem" }}>
            <div>
              <div className="kpi-label" style={{ color: "#fbbf24", marginBottom: "0.2rem" }}>1. Platz (Sieger)</div>
              <input
                type="text"
                list={datalistId}
                placeholder="Name eingeben oder auswählen…"
                value={p1}
                onChange={(e) => setP1(e.target.value)}
                style={{ width: "100%" }}
                required
              />
            </div>
            <div>
              <div className="kpi-label" style={{ color: "#e2e8f0", marginBottom: "0.2rem" }}>2. Platz</div>
              <input
                type="text"
                list={datalistId}
                placeholder="Name eingeben oder auswählen…"
                value={p2}
                onChange={(e) => setP2(e.target.value)}
                style={{ width: "100%" }}
                required
              />
            </div>
            <div>
              <div className="kpi-label" style={{ color: "#fb923c", marginBottom: "0.2rem" }}>3. Platz</div>
              <input
                type="text"
                list={datalistId}
                placeholder="Name eingeben oder auswählen…"
                value={p3}
                onChange={(e) => setP3(e.target.value)}
                style={{ width: "100%" }}
                required
              />
            </div>
          </div>

          <button type="submit" className="btn primary" disabled={saving} style={{ justifyContent: "center" }}>
            {saving ? "Speichert…" : "Tipp speichern"}
          </button>
        </form>

        {/* RECHTE SPALTE: Tipps für diesen Bewerb + Auswertung */}
        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h4 className="panel-title">Tipps · {resolvedEventLabel}</h4>
              <div className="muted-text num" style={{ fontSize: "0.71rem" }}>
                {picksForSelectedEvent.length} abgegeben
                {resultForSelectedEvent ? " · Ausgewertet" : " · Offen"}
              </div>
            </div>
          </div>

          {resultForSelectedEvent && (
            <div
              className="kpi-box"
              style={{ borderColor: "rgba(0, 210, 122, 0.45)", background: "rgba(0, 210, 122, 0.08)" }}
            >
              <div className="kpi-label" style={{ color: "#4ce8a1" }}>Offizielles Podest</div>
              <div style={{ fontSize: "0.84rem", fontWeight: 700, marginTop: "0.2rem" }}>
                <span style={{ color: "#fbbf24" }}>1. {resultForSelectedEvent.p1}</span> ·{" "}
                <span>2. {resultForSelectedEvent.p2}</span> ·{" "}
                <span style={{ color: "#fb923c" }}>3. {resultForSelectedEvent.p3}</span>
              </div>
            </div>
          )}

          <div className="lb-list">
            {picksForSelectedEvent.map((pk) => {
              const sc = resultForSelectedEvent ? scoreTippspielPick(pk, resultForSelectedEvent) : null;
              const isMine = normalizeTipName(pk.playerName) === normalizeTipName(playerName);
              return (
                <div key={`${pk.eventId}-${pk.playerName}`} className="lb-item" style={{ padding: "0.55rem 0.72rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                      <strong style={{ fontSize: "0.86rem" }}>{pk.playerName}</strong>
                      {sc?.perfectPodium && <span className="pill green" style={{ fontSize: "0.6rem" }}>Perfekt +3</span>}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                      {sc !== null ? (
                        <span className="pill blue num" style={{ fontWeight: 800 }}>+{sc.points} Pkt</span>
                      ) : isMine ? (
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: "0.14rem 0.42rem", fontSize: "0.68rem" }}
                          onClick={() => handleDeletePick(pk.eventId, pk.playerName)}
                        >
                          Löschen
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div className="muted-text" style={{ fontSize: "0.76rem", marginTop: "0.25rem", display: "flex", flexWrap: "wrap", gap: "0.55rem" }}>
                    {[pk.p1, pk.p2, pk.p3].map((name, idx) => {
                      const pts = sc?.perSlot[idx] ?? null;
                      return (
                        <span key={idx} style={{ color: pts === 5 ? "#fbbf24" : pts === 2 ? "#38bdf8" : undefined }}>
                          {idx + 1}. {name}
                          {pts !== null && pts > 0 && <strong className="num"> (+{pts})</strong>}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {picksForSelectedEvent.length === 0 && (
              <div className="muted-text center" style={{ padding: "1.1rem", fontSize: "0.8rem" }}>
                Für diesen Bewerb hat noch niemand getippt.
              </div>
            )}
          </div>

          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginTop: "auto" }}>
            {pickSport === "ski-jumping" && activeSkiPreset && (
              <button
                type="button"
                className="btn"
                style={{ fontSize: "0.73rem" }}
                disabled={saving}
                onClick={handleAutoSyncFisResult}
              >
                FIS-Ergebnis automatisch auswerten
              </button>
            )}
            <button
              type="button"
              className="btn"
              style={{ fontSize: "0.73rem" }}
              onClick={() => setShowManualResult((v) => !v)}
            >
              {showManualResult ? "Abbrechen" : "Podest manuell eintragen"}
            </button>
          </div>

          {showManualResult && (
            <form onSubmit={handleManualResult} style={{ display: "flex", flexDirection: "column", gap: "0.4rem", paddingTop: "0.45rem", borderTop: "1px solid var(--border-subtle)" }}>
              <input type="text" list={datalistId} placeholder="Offiziell 1. Platz" value={resP1} onChange={(e) => setResP1(e.target.value)} style={{ width: "100%" }} required />
              <input type="text" list={datalistId} placeholder="Offiziell 2. Platz" value={resP2} onChange={(e) => setResP2(e.target.value)} style={{ width: "100%" }} required />
              <input type="text" list={datalistId} placeholder="Offiziell 3. Platz" value={resP3} onChange={(e) => setResP3(e.target.value)} style={{ width: "100%" }} required />
              <button type="submit" className="btn primary" disabled={saving} style={{ justifyContent: "center" }}>
                Ergebnis speichern &amp; Punkte berechnen
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
