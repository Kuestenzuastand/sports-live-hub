import { useState } from "react";
import { SPORT_MODULES, type SportId } from "../shared/sports";
import { SkiJumpingView } from "./features/ski-jumping/SkiJumpingView";
import { Formula1View } from "./features/formula1/Formula1View";

export function App() {
  const [activeSport, setActiveSport] = useState<SportId>("ski-jumping");

  const currentMeta = SPORT_MODULES.find((m) => m.id === activeSport) ?? SPORT_MODULES[0];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span style={{ fontSize: "1.5rem" }}>{currentMeta.icon}</span>
          <div>
            <div className="brand-title">Sports Live Hub</div>
            <div className="brand-sub">{currentMeta.tagline}</div>
          </div>
        </div>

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
      </header>

      <main>
        {activeSport === "ski-jumping" ? <SkiJumpingView /> : <Formula1View />}
      </main>
    </div>
  );
}
