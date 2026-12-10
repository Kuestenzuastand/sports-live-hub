import { useState } from "react";
import { SPORT_MODULES, type SportId } from "../shared/sports";
import {
  BrandLogoMark,
  IconBell,
  IconBellOff,
  IconClock,
  IconF1,
  IconSki,
  IconTv,
  IconX,
} from "./components/Icons";
import { useSecondScreenPrefs } from "./lib/secondScreen";
import { SkiJumpingView } from "./features/ski-jumping/SkiJumpingView";
import { Formula1View } from "./features/formula1/Formula1View";

export function App() {
  const [activeSport, setActiveSport] = useState<SportId>("ski-jumping");
  const [delayOpen, setDelayOpen] = useState(false);
  const { prefs, setTvDelaySec, toggleAudioAlerts, toggleTvMode } = useSecondScreenPrefs();

  return (
    <div
      className={`app-shell ${prefs.tvMode ? "tv-mode" : ""}`}
      data-sport={activeSport}
    >
      <header className="topbar">
        {/* Brand + Sport Switcher */}
        <div style={{ display: "flex", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
          <div className="brand">
            <BrandLogoMark size={26} />
            <div>
              <div className="brand-title">Sports Live Hub</div>
              {!prefs.tvMode && (
                <div className="brand-sub">
                  {activeSport === "ski-jumping"
                    ? "FIS Alpine Telemetry"
                    : "F1 Pit-Wall Telemetry"}
                </div>
              )}
            </div>
          </div>

          <nav className="sport-tabs" aria-label="Sportart auswählen">
            {SPORT_MODULES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`sport-tab ${activeSport === m.id ? "active" : ""}`}
                onClick={() => setActiveSport(m.id)}
              >
                {m.id === "ski-jumping" ? <IconSki size={15} /> : <IconF1 size={15} />}
                <span>{m.shortName}</span>
              </button>
            ))}
          </nav>
        </div>

        {/* Compact Second-Screen Utilities (TV-Delay Popover, Audio Alerts, TV Mode) */}
        <div className="header-utilities">
          <button
            type="button"
            className={`util-btn ${prefs.tvDelaySec > 0 ? "active" : ""}`}
            onClick={() => setDelayOpen((v) => !v)}
            title="TV-Delay Spoiler-Schutz (Stream-Versatz ausgleichen)"
          >
            <IconClock size={14} />
            <span className="num">
              {prefs.tvDelaySec > 0 ? `Sync -${prefs.tvDelaySec}s` : "TV-Sync"}
            </span>
          </button>

          <button
            type="button"
            className={`util-btn ${prefs.audioAlertsEnabled ? "active" : ""}`}
            onClick={toggleAudioAlerts}
            title={
              prefs.audioAlertsEnabled
                ? "Audio-Alerts aktiv (Klick zum Deaktivieren)"
                : "Audio-Alerts aktivieren (Favoriten-Start, Safety Car, Pitstops)"
            }
          >
            {prefs.audioAlertsEnabled ? <IconBell size={14} /> : <IconBellOff size={14} />}
            <span>{prefs.audioAlertsEnabled ? "Alerts" : "Stumm"}</span>
          </button>

          <button
            type="button"
            className={`util-btn ${prefs.tvMode ? "active" : ""}`}
            onClick={toggleTvMode}
            title="TV- / Couch-Modus umschalten"
          >
            <IconTv size={14} />
            <span>TV-Modus</span>
          </button>

          {delayOpen && (
            <div className="delay-popover">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "0.5rem",
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "0.95rem",
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                  }}
                >
                  TV-Delay Spoiler-Schutz
                </span>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: "0.18rem 0.35rem" }}
                  onClick={() => setDelayOpen(false)}
                >
                  <IconX size={13} />
                </button>
              </div>
              <p
                className="muted-text"
                style={{ fontSize: "0.75rem", margin: "0 0 0.65rem", lineHeight: 1.4 }}
              >
                Verzögert Live-Updates exakt um den Versatz deines TV-Streams (Sky, ORF, DAZN, F1TV).
              </p>

              <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap", marginBottom: "0.65rem" }}>
                {[0, 15, 25, 35, 45].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`btn ${prefs.tvDelaySec === preset ? "primary" : ""}`}
                    style={{ fontSize: "0.72rem", padding: "0.22rem 0.48rem" }}
                    onClick={() => setTvDelaySec(preset)}
                  >
                    {preset === 0 ? "Echtzeit" : `-${preset}s`}
                  </button>
                ))}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={prefs.tvDelaySec}
                  onChange={(e) => setTvDelaySec(Number(e.target.value))}
                  style={{ flex: 1 }}
                />
                <span className="num" style={{ fontSize: "0.82rem", fontWeight: 700, minWidth: "38px", textAlign: "right" }}>
                  -{prefs.tvDelaySec}s
                </span>
              </div>
            </div>
          )}
        </div>
      </header>

      <main>
        {activeSport === "ski-jumping" ? (
          <SkiJumpingView
            tvDelaySec={prefs.tvDelaySec}
            audioAlertsEnabled={prefs.audioAlertsEnabled}
            tvMode={prefs.tvMode}
          />
        ) : (
          <Formula1View
            tvDelaySec={prefs.tvDelaySec}
            audioAlertsEnabled={prefs.audioAlertsEnabled}
            tvMode={prefs.tvMode}
          />
        )}
      </main>
    </div>
  );
}
