import { useState } from "react";
import type { SportId } from "../shared/sports";
import { AppSheet } from "./components/AppSheet";
import {
  BrandLogoMark,
  IconActivity,
  IconBell,
  IconBellOff,
  IconClock,
  IconF1,
  IconList,
  IconMap,
  IconMountain,
  IconRadio,
  IconSettings,
  IconSki,
  IconSliders,
  IconTrophy,
  IconTv,
  IconZap,
} from "./components/Icons";
import { useSecondScreenPrefs } from "./lib/secondScreen";
import { SkiJumpingView, type SkiTab } from "./features/ski-jumping/SkiJumpingView";
import { Formula1View, type F1Tab } from "./features/formula1/Formula1View";

const SKI_NAV: Array<{ id: SkiTab; label: string; shortLabel: string; icon: typeof IconMountain }> = [
  { id: "live", label: "Schanze & Live", shortLabel: "Live", icon: IconMountain },
  { id: "tactics", label: "Taktik, H2H & Schanzen", shortLabel: "Taktik", icon: IconSliders },
  { id: "ko", label: "Kalender, WM & News", shortLabel: "Kalender", icon: IconList },
  { id: "gwc", label: "Weltcup & Wertungen", shortLabel: "Weltcup", icon: IconTrophy },
  { id: "tipps", label: "Freunde-Tippspiel", shortLabel: "Tipps", icon: IconZap },
];

const F1_NAV: Array<{ id: F1Tab; label: string; shortLabel: string; icon: typeof IconMap }> = [
  { id: "timing", label: "Track & Timing", shortLabel: "Live", icon: IconMap },
  { id: "telemetry", label: "Telemetrie & Zoom", shortLabel: "Telemetrie", icon: IconActivity },
  { id: "strategy", label: "Strategie & Gaps", shortLabel: "Strategie", icon: IconSliders },
  { id: "radio", label: "Boxenfunk", shortLabel: "Funk", icon: IconRadio },
  { id: "tipps", label: "Freunde-Tippspiel", shortLabel: "Tipps", icon: IconZap },
];

export function App() {
  const [activeSport, setActiveSport] = useState<SportId>("ski-jumping");
  const [skiTab, setSkiTab] = useState<SkiTab>("live");
  const [f1Tab, setF1Tab] = useState<F1Tab>("timing");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const { prefs, setTvDelaySec, toggleAudioAlerts, toggleTvMode } = useSecondScreenPrefs();

  const navItems = activeSport === "ski-jumping" ? SKI_NAV : F1_NAV;
  const activeTabId = activeSport === "ski-jumping" ? skiTab : f1Tab;

  const handleSelectTab = (id: string) => {
    if (activeSport === "ski-jumping") setSkiTab(id as SkiTab);
    else setF1Tab(id as F1Tab);
  };

  return (
    <div
      className={`cockpit-shell ${prefs.tvMode ? "tv-mode" : ""}`}
      data-sport={activeSport}
    >
      {/* =========================================================
          DESKTOP LEFT BROADCAST RAIL (228px)
         ========================================================= */}
      <aside className="desktop-rail" aria-label="Hauptnavigation">
        <div className="rail-brand">
          <BrandLogoMark size={26} />
          <div>
            <div className="rail-brand-title">Sports Hub</div>
            <div className="rail-brand-sub">
              {activeSport === "ski-jumping" ? "Alpine Timing" : "F1 Pit Wall"}
            </div>
          </div>
        </div>

        {/* Sport Switcher */}
        <div className="rail-sport-switch">
          <button
            type="button"
            className={`rail-sport-btn ${activeSport === "ski-jumping" ? "active" : ""}`}
            onClick={() => setActiveSport("ski-jumping")}
          >
            <IconSki size={14} /> Ski
          </button>
          <button
            type="button"
            className={`rail-sport-btn ${activeSport === "formula1" ? "active" : ""}`}
            onClick={() => setActiveSport("formula1")}
          >
            <IconF1 size={14} /> F1
          </button>
        </div>

        {/* Navigation Links */}
        <div>
          <div className="rail-section-label">Ansichten</div>
          <nav className="rail-nav">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`rail-nav-item ${activeTabId === item.id ? "active" : ""}`}
                  onClick={() => handleSelectTab(item.id)}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Second-Screen Utilities anchored at bottom of rail */}
        <div className="rail-footer">
          <div className="rail-section-label">Second Screen</div>
          <button
            type="button"
            className={`rail-util-btn ${prefs.tvDelaySec > 0 ? "active" : ""}`}
            onClick={() => setSettingsOpen(true)}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
              <IconClock size={14} /> TV-Sync
            </span>
            <span className="num">{prefs.tvDelaySec > 0 ? `-${prefs.tvDelaySec}s` : "0s"}</span>
          </button>

          <button
            type="button"
            className={`rail-util-btn ${prefs.audioAlertsEnabled ? "active" : ""}`}
            onClick={toggleAudioAlerts}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
              {prefs.audioAlertsEnabled ? <IconBell size={14} /> : <IconBellOff size={14} />}
              Audio-Alerts
            </span>
            <span>{prefs.audioAlertsEnabled ? "AN" : "AUS"}</span>
          </button>

          <button
            type="button"
            className={`rail-util-btn ${prefs.tvMode ? "active" : ""}`}
            onClick={toggleTvMode}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
              <IconTv size={14} /> Couch-Modus
            </span>
            <span>{prefs.tvMode ? "AN" : "AUS"}</span>
          </button>
        </div>
      </aside>

      {/* =========================================================
          MOBILE 52px APP TOPBAR (Zero Bloat)
         ========================================================= */}
      <header className="mobile-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
          <BrandLogoMark size={24} />
          <div className="mobile-sport-pill">
            <button
              type="button"
              className={`mobile-sport-btn ${activeSport === "ski-jumping" ? "active" : ""}`}
              onClick={() => setActiveSport("ski-jumping")}
            >
              <IconSki size={14} /> Skispringen
            </button>
            <button
              type="button"
              className={`mobile-sport-btn ${activeSport === "formula1" ? "active" : ""}`}
              onClick={() => setActiveSport("formula1")}
            >
              <IconF1 size={14} /> Formel 1
            </button>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
          {prefs.tvDelaySec > 0 && (
            <button
              type="button"
              className="pill blue num"
              style={{ border: "1px solid var(--sport-accent-border)", cursor: "pointer" }}
              onClick={() => setSettingsOpen(true)}
            >
              -{prefs.tvDelaySec}s
            </button>
          )}
          <button
            type="button"
            className={`icon-btn ${prefs.tvDelaySec > 0 || prefs.audioAlertsEnabled ? "active" : ""}`}
            onClick={() => setSettingsOpen(true)}
            aria-label="Second-Screen Einstellungen"
          >
            <IconSettings size={16} />
          </button>
        </div>
      </header>

      {/* =========================================================
          MAIN BROADCAST STAGE
         ========================================================= */}
      <main className="cockpit-main">
        {prefs.tvMode && (
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.5rem" }}>
            <button type="button" className="btn" onClick={toggleTvMode}>
              <IconTv size={14} /> Couch-Modus beenden
            </button>
          </div>
        )}

        {activeSport === "ski-jumping" ? (
          <SkiJumpingView
            activeTab={skiTab}
            onChangeTab={setSkiTab}
            tvDelaySec={prefs.tvDelaySec}
            audioAlertsEnabled={prefs.audioAlertsEnabled}
            tvMode={prefs.tvMode}
          />
        ) : (
          <Formula1View
            activeTab={f1Tab}
            onChangeTab={setF1Tab}
            tvDelaySec={prefs.tvDelaySec}
            audioAlertsEnabled={prefs.audioAlertsEnabled}
            tvMode={prefs.tvMode}
          />
        )}
      </main>

      {/* =========================================================
          MOBILE NATIVE BOTTOM TAB BAR
         ========================================================= */}
      <nav className="mobile-bottom-nav" aria-label="Ansichten">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`bottom-nav-item ${activeTabId === item.id ? "active" : ""}`}
              onClick={() => handleSelectTab(item.id)}
            >
              <Icon size={19} />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* =========================================================
          SECOND-SCREEN SETTINGS SHEET (TV-Delay, Audio-Alerts, Couch-Modus)
         ========================================================= */}
      <AppSheet
        open={settingsOpen}
        title="Second-Screen Setup"
        subtitle="Spoiler-Schutz, Hinweistöne & TV-Ansicht"
        onClose={() => setSettingsOpen(false)}
      >
        <div className="panel">
          <div className="panel-header" style={{ marginBottom: "0.5rem" }}>
            <h3 className="panel-title">
              <IconClock size={15} /> TV-Delay Spoiler-Schutz
            </h3>
            <span className="pill blue num">
              {prefs.tvDelaySec > 0 ? `-${prefs.tvDelaySec}s` : "Echtzeit"}
            </span>
          </div>
          <p className="muted-text" style={{ fontSize: "0.78rem", margin: "0 0 0.75rem", lineHeight: 1.45 }}>
            Puffert eingehende Live-Updates genau um den Stream-Versatz von Sky, ORF, DAZN oder F1TV.
          </p>
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
            {[0, 15, 25, 35, 45].map((sec) => (
              <button
                key={sec}
                type="button"
                className={`btn ${prefs.tvDelaySec === sec ? "primary" : ""}`}
                onClick={() => setTvDelaySec(sec)}
              >
                {sec === 0 ? "Echtzeit" : `-${sec}s`}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={60}
            step={1}
            value={prefs.tvDelaySec}
            onChange={(e) => setTvDelaySec(Number(e.target.value))}
            style={{ width: "100%" }}
          />
        </div>

        <button
          type="button"
          className={`sheet-list-item ${prefs.audioAlertsEnabled ? "active" : ""}`}
          onClick={toggleAudioAlerts}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>Audio-Hinweistöne</div>
            <div className="muted-text" style={{ fontSize: "0.75rem", marginTop: "2px" }}>
              Dezent bei Favoriten-Start, Safety Car &amp; Boxenstopps
            </div>
          </div>
          <span className={`pill ${prefs.audioAlertsEnabled ? "green" : "muted"}`}>
            {prefs.audioAlertsEnabled ? "AN" : "AUS"}
          </span>
        </button>

        <button
          type="button"
          className={`sheet-list-item ${prefs.tvMode ? "active" : ""}`}
          onClick={() => {
            toggleTvMode();
            setSettingsOpen(false);
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>Couch- / TV-Modus</div>
            <div className="muted-text" style={{ fontSize: "0.75rem", marginTop: "2px" }}>
              Blendet Navigation aus &amp; vergrößert Live-Zahlen
            </div>
          </div>
          <span className={`pill ${prefs.tvMode ? "green" : "muted"}`}>
            {prefs.tvMode ? "AN" : "AUS"}
          </span>
        </button>

        <form method="POST" action="/_auth/logout" style={{ marginTop: "0.25rem" }}>
          <button
            type="submit"
            className="sheet-list-item"
            style={{ width: "100%" }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.86rem" }}>Privater Zugang · Abmelden</div>
              <div className="muted-text" style={{ fontSize: "0.73rem", marginTop: "2px" }}>
                Beendet die 90-Tage-Sitzung auf diesem Gerät
              </div>
            </div>
            <span className="pill muted">Logout</span>
          </button>
        </form>
      </AppSheet>
    </div>
  );
}
