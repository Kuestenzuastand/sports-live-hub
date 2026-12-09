# 🏔️🏎️ Sports Live Hub – Multi-Sport Telemetrie & Strategie PWA

Modulare Live-Telemetrie-Web-App (installierbare PWA für Handy & Desktop) mit integriertem **Cloudflare Worker** als Proxy, Parser & Edge-Cache – vorbereitet für beliebige Sportarten.

## Enthalten

### 🎿 Skispringen (FIS Live Telemetry)
- **Animierte SVG-Schanzen-Ansicht** mit **5 Windmesser-Stationen** entlang des Hangs, **Windkorridor-Anzeige**, **Wind-Verlauf der letzten Sprünge**, **Startampel (Grün/Gelb/Rot)**, **Gate**, **grüner To-Beat-Laserlinie**, **Aktuellem & Nächstem Springer**.
- **Vollständige Live-Sprung-Telemetrie** (`live.fis-ski.com`): Anlaufgeschwindigkeit (`Speed`), `Wind (m/s)`, `Wind Comp`, `Gate`, `Gate Comp`, Haltungs-/Weitennoten, Durchgangs- & Gesamtpunkte.
- **Simulations-Modus** zum Testen von Windwechseln, Windpausen und Gate-Änderungen außerhalb laufender Springen.
- **Gesamtweltcup Top 10 (Herren & Damen)** direkt angebunden an dein Kalender-Repo (`fis-skispringen-kalender/status.json`).

### 🏎️ Formel 1 (Pit Wall – Telemetrie & Strategie)
- **Live Timing Tower & Minisektoren** (`S1`, `S2`, `S3` in Lila/Grün/Gelb/Pit), Reifen-Badges (`S`/`M`/`H`/`I`/`W` + Alter), Abstände & Speed Traps.
- **Synchronisierter 2-Fahrer-Runden-Telemetrie-Vergleich:** Zeitdelta ($\Delta t$), Geschwindigkeit (km/h), Gaspedal (%), Bremszonen, Gangwahl (1–8) und DRS-Aktivierung über die Rundendistanz mit synchronisiertem Live-Cursor.
- **Strategie-Zentrale:** Interaktiver **Pit-Window- & Undercut-Rechner** (Normal vs. VSC/SC, Rejoin-Position, Clean Air vs. Traffic), **Reifen-Stint-Timeline**, **Reifenabbau-Kurve**, **Streckenwetter** und **Race Control**.
- **Runden-Replay-Modus** für jede 2023–2026er Session über OpenF1 Free.

---

## 💻 Lokal starten

```powershell
# Hinweis Windows PowerShell: npm.cmd nutzen (und bei Bedarf System-Zertifikate aktivieren)
$env:NODE_OPTIONS = "--use-system-ca"
npm.cmd install
npm.cmd run dev
```

Frontend + Cloudflare Worker laufen gemeinsam unter `http://localhost:5173`.

## 🧪 Tests & Build

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

## 🚀 Kostenlos auf Cloudflare Workers deployen (Frontend + API aus einer Hand)

```powershell
npx.cmd wrangler login
npm.cmd run deploy
```

*(Optional für Formel 1 Echtzeit-Live-Rennen ab 2027 mit OpenF1-Sponsor-Abo:)*
```powershell
npx.cmd wrangler secret put OPENF1_USERNAME
npx.cmd wrangler secret put OPENF1_PASSWORD
```
