import { useState } from "react";
import { SPORT_MODULES, type SportId } from "../shared/sports";
import { useSecondScreenPrefs } from "./lib/secondScreen";
import { SkiJumpingView } from "./features/ski-jumping/SkiJumpingView";
import { Formula1View } from "./features/formula1/Formula1View";

export function App() {
  const [activeSport, setActiveSport] = useState<SportId>("ski-jumping");
  const { prefs, setTvDelaySec, toggleAudioAlerts, toggleTvMode } = useSecondScreenPrefs();

  const currentMeta = SPORT_MODULES.find((m) => m.id === activeSport) ?? SPORT_MODULES[0];

  return (
    <div className={`app-shell ${prefs.tvMode ? "tv-mode" : ""}`}>
      <header className="topbar">
        <div className="brand">
          <span style={{ fontSize: "1.5rem" }}>{currentMeta.icon}</span>
          <div>
            <div className="brand-title">Sports Live Hub</div>
            {!prefs.tvMode && <div className="brand-sub">{currentMeta.tagline}</div>}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
          <nav className="sport-tabs" aria-label="Sportart auswählen">
            {SPORT_MODULES.map((m) => (
              <button
                key={m.id}
                className={`sport-tab ${activeSport === m.id ? "active" : ""}`}
                onClick={() => setActiveSport(m.id)}
              >
                <span>{m.icon}</span>
                <span>{m.shortName}</span>
              </button>
            ))}
          </nav>

          <button
            type="button"
            className={`btn ${prefs.tvMode ? "primary" : ""}`}
            style={{ fontSize: "0.8rem", padding: "0.42rem 0.75rem" }}
            onClick={toggleTvMode}
            title="Couch-/TV-Modus: Menüs ausblenden & Live-Anzeigen vergrößern"
          >
            📺 {prefs.tvMode ? "TV-Modus AN" : "TV-Modus"}
          </button>
        </div>
      </header>

      <main>
        {activeSport === "ski-jumping" ? (
          <SkiJumpingView
            tvDelaySec={prefs.tvDelaySec}
            onChangeTvDelaySec={setTvDelaySec}
            audioAlertsEnabled={prefs.audioAlertsEnabled}
            onToggleAudioAlerts={toggleAudioAlerts}
            tvMode={prefs.tvMode}
          />
        ) : (
          <Formula1View
            tvDelaySec={prefs.tvDelaySec}
            onChangeTvDelaySec={setTvDelaySec}
            audioAlertsEnabled={prefs.audioAlertsEnabled}
            onToggleAudioAlerts={toggleAudioAlerts}
            tvMode={prefs.tvMode}
          />
        )}
      </main>
    </div>
  );
}
