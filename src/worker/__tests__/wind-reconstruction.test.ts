import { describe, expect, it } from "vitest";
import {
  WindFlightReconstructor,
  computeBlockInverseWind,
  estimateRoundSlopeProfile,
  getWindZoneDefinitions,
  reconstructWindZonesBatch,
  trimFlightWindSeries,
} from "../../shared/wind-reconstruction";

describe("Ski Jumping Wind-Zone Reconstruction (Inverse Moving Average & Live State Machine)", () => {
  it("trims leading inrun duplicates and trailing frozen post-landing values", () => {
    const raw = [0.0, 0.0, 0.4, 0.35, 0.28, 0.2, 0.1, 0.02, -0.06, -0.15, -0.15, -0.15];
    expect(trimFlightWindSeries(raw)).toEqual([0.4, 0.35, 0.28, 0.2, 0.1, 0.02, -0.06, -0.15]);
  });

  it("reproduces exact smoothed block inverse moving average from Turn 8 example", () => {
    const series = [0.4, 0.35, 0.28, 0.2, 0.1, 0.02, -0.06, -0.15];
    expect(computeBlockInverseWind(series, 0, 2)).toBe(0.35);
    expect(computeBlockInverseWind(series, 2, 4)).toBe(0.05);
    expect(computeBlockInverseWind(series, 4, 6)).toBe(-0.34);
    expect(computeBlockInverseWind(series, 6, 8)).toBe(-0.66);
  });

  it("maps fixed-interval ticks into 5 Large-Hill zones and leaves unreached bottom zones null on short jumps", () => {
    // 0.4s ticks, 10 ticks = 4.0s flight → alle 5 Zonen befüllt
    const longFlight = [0.6, 0.55, 0.45, 0.35, 0.22, 0.12, 0.02, -0.08, -0.16, -0.22];
    const zonesLong = reconstructWindZonesBatch(longFlight, 0.4, 142);
    expect(zonesLong).toHaveLength(5);
    expect(zonesLong.every((z) => z.speedMs !== null && z.status === "locked")).toBe(true);
    // Oben Aufwind, unten Rückenwind
    expect(zonesLong[0].speedMs!).toBeGreaterThan(0.4);
    expect(zonesLong[4].speedMs!).toBeLessThan(-0.4);

    // Kurzer Sprung: 6 Ticks * 0.4s = 2.4s → W1, W2, W3 erreicht; W4 & W5 bleiben leer!
    const shortFlight = [0.5, 0.45, 0.35, 0.25, 0.15, 0.05];
    const zonesShort = reconstructWindZonesBatch(shortFlight, 0.4, 142);
    expect(zonesShort[0].speedMs).not.toBeNull();
    expect(zonesShort[1].speedMs).not.toBeNull();
    expect(zonesShort[2].speedMs).not.toBeNull();
    expect(zonesShort[3].speedMs).toBeNull();
    expect(zonesShort[3].status).toBe("unreached");
    expect(zonesShort[4].speedMs).toBeNull();
    expect(zonesShort[4].status).toBe("unreached");
  });

  it("runs as a live real-time state machine: skips pre-roll, updates active zone, locks passed zones, freezes on landing", () => {
    const engine = new WindFlightReconstructor(142, 0.4);
    const t0 = 1_700_000_000_000;

    // Vorlauf am Balken (identische Werte werden ignoriert)
    let snap = engine.pushTick({ jumperKey: "45", timestampMs: t0, windAvgMs: 0.0 });
    expect(snap.phase).toBe("waiting");
    snap = engine.pushTick({ jumperKey: "45", timestampMs: t0 + 400, windAvgMs: 0.0 });
    expect(snap.phase).toBe("waiting");

    // Flug beginnt (Tick 1..2 → Zone 1: 0.0–0.8s)
    snap = engine.pushTick({ jumperKey: "45", timestampMs: t0 + 800, windAvgMs: 0.8 });
    expect(snap.phase).toBe("flying");
    expect(snap.zones[0].speedMs).toBe(0.8);
    expect(snap.zones[0].status).toBe("active");

    snap = engine.pushTick({ jumperKey: "45", timestampMs: t0 + 1200, windAvgMs: 0.7 });
    expect(snap.zones[0].speedMs).toBe(0.7);

    // Eintritt in Zone 2 (Tick 3 = 1.2s) → Zone 1 rastet bei 0.70 ein, Zone 2 startet geglättet (preliminary)
    snap = engine.pushTick({ jumperKey: "45", timestampMs: t0 + 1600, windAvgMs: 0.5 });
    expect(snap.hasLiveZoneReconstruction).toBe(true);
    expect(snap.zones[0].status).toBe("locked");
    expect(snap.zones[0].speedMs).toBe(0.7);
    expect(snap.zones[1].status).toBe("preliminary");

    // Tick 4 (1.6s) → Zone 2 voll aktiv (kein preliminary mehr), Zone 1 bleibt unverändert bei 0.70!
    snap = engine.pushTick({ jumperKey: "45", timestampMs: t0 + 2000, windAvgMs: 0.4 });
    expect(snap.zones[0].speedMs).toBe(0.7);
    expect(snap.zones[1].status).toBe("active");
    expect(snap.zones[1].speedMs).toBe(0.1);

    // Landung (2 identische Endwerte) → friert ein, tiefere Zonen bleiben unreached
    snap = engine.pushTick({ jumperKey: "45", timestampMs: t0 + 2400, windAvgMs: 0.4 });
    snap = engine.pushTick({ jumperKey: "45", timestampMs: t0 + 2800, windAvgMs: 0.4 });
    expect(snap.phase).toBe("landed");
    expect(snap.zones[1].status).toBe("locked");
    expect(snap.zones[4].status).toBe("unreached");

    // Nächster Springer setzt automatisch zurück
    snap = engine.pushTick({ jumperKey: "46", timestampMs: t0 + 30000, windAvgMs: -0.2 });
    expect(snap.jumperKey).toBe("46");
    expect(snap.phase).toBe("waiting");
    expect(snap.inFlightTickCount).toBe(0);
  });

  it("supports ski flying 6-zone profile and regularized round slope profile fallback", () => {
    expect(getWindZoneDefinitions(240)).toHaveLength(6);
    expect(getWindZoneDefinitions(106)).toHaveLength(5);

    // Synthetischer Durchgang: oben Rückenwind (-0.8), unten starker Aufwind (+1.0)
    // Kurze Sprünge kriegen nur oben ab → negativ; weite Sprünge kriegen unten Aufwind ab → deutlich positiver!
    const history = [
      { bib: 1, name: "A", nation: "AUT", windMs: -0.75, windComp: 8.1, distanceM: 92 },
      { bib: 2, name: "B", nation: "GER", windMs: -0.62, windComp: 6.7, distanceM: 102 },
      { bib: 3, name: "C", nation: "NOR", windMs: -0.35, windComp: 3.8, distanceM: 118 },
      { bib: 4, name: "D", nation: "SLO", windMs: -0.05, windComp: 0.5, distanceM: 132 },
      { bib: 5, name: "E", nation: "JPN", windMs: 0.15, windComp: -1.6, distanceM: 141 },
      { bib: 6, name: "F", nation: "POL", windMs: -0.58, windComp: 6.2, distanceM: 104 },
      { bib: 7, name: "G", nation: "SUI", windMs: 0.1, windComp: -1.1, distanceM: 138 },
    ];
    const profile = estimateRoundSlopeProfile([], history, 125, 142);
    expect(profile).not.toBeNull();
    expect(profile!.zones).toHaveLength(3);
    // Unten klar positiver als oben!
    expect(profile!.zones[2].speedMs).toBeGreaterThan(profile!.zones[0].speedMs);
  });

  it("reconstructs live zones from real Engelberg AnyCable WebSocket bursts + delayed post-landing wind", () => {
    const engine = new WindFlightReconstructor(140);
    const t0 = 1_766_150_800_000;

    // Vorlauf am Balken (-0.37 ohne Speed)
    let snap = engine.pushTick({ jumperKey: "39:Luisa Goerlich", timestampMs: t0, windAvgMs: -0.37, hasTakeoffSpeed: false, hasLanded: false });
    expect(snap.phase).toBe("waiting");

    // Absprung: speed=94.8 kommt rein (Wind noch -0.37) -> Flug startet als Tick 1!
    snap = engine.pushTick({ jumperKey: "39:Luisa Goerlich", timestampMs: t0 + 7671, windAvgMs: -0.37, hasTakeoffSpeed: true, hasLanded: false });
    expect(snap.phase).toBe("flying");
    expect(snap.inFlightTickCount).toBe(1);

    // +301ms: Wind ändert sich auf -0.32, gefolgt von 3 AnyCable-Duplikat-Bursts binnen 300ms
    snap = engine.pushTick({ jumperKey: "39:Luisa Goerlich", timestampMs: t0 + 7972, windAvgMs: -0.32, hasTakeoffSpeed: true, hasLanded: false });
    snap = engine.pushTick({ jumperKey: "39:Luisa Goerlich", timestampMs: t0 + 7996, windAvgMs: -0.32, hasTakeoffSpeed: true, hasLanded: false });
    snap = engine.pushTick({ jumperKey: "39:Luisa Goerlich", timestampMs: t0 + 8005, windAvgMs: -0.32, hasTakeoffSpeed: true, hasLanded: false });
    snap = engine.pushTick({ jumperKey: "39:Luisa Goerlich", timestampMs: t0 + 8289, windAvgMs: -0.32, hasTakeoffSpeed: true, hasLanded: false });
    expect(snap.phase).toBe("flying"); // Darf durch Bursts NICHT als gelandet markiert werden!
    expect(snap.inFlightTickCount).toBe(2);

    // +2317ms: Wind ändert sich im Mittelhang auf -0.31 -> Tick 3!
    snap = engine.pushTick({ jumperKey: "39:Luisa Goerlich", timestampMs: t0 + 9988, windAvgMs: -0.31, hasTakeoffSpeed: true, hasLanded: false });
    expect(snap.hasLiveZoneReconstruction).toBe(true);
    expect(snap.inFlightTickCount).toBe(3);

    // Landung (len=117.5 mit altem Wind -0.31), 57ms später finaler Landewind -0.34 -> Tick 4 + Abschluss!
    snap = engine.pushTick({ jumperKey: "39:Luisa Goerlich", timestampMs: t0 + 17538, windAvgMs: -0.31, hasTakeoffSpeed: true, hasLanded: true });
    expect(snap.phase).toBe("flying");
    snap = engine.pushTick({ jumperKey: "39:Luisa Goerlich", timestampMs: t0 + 17595, windAvgMs: -0.34, hasTakeoffSpeed: true, hasLanded: true });
    expect(snap.phase).toBe("landed");
    expect(snap.inFlightTickCount).toBe(4);
    expect(snap.hasLiveZoneReconstruction).toBe(true);
    // Alle 5 Zonen (W1..W5) sind lückenlos befüllt (keine "—"-Löcher in W2/W3 mehr!)
    expect(snap.zones.every((z) => z.speedMs !== null && z.status === "locked")).toBe(true);
  });

  it("handles 2-tick jumps, steady-wind flights, and 0.00 m/s takeoffs consistently", () => {
    const engine = new WindFlightReconstructor(140);
    const t0 = 1_766_151_000_000;

    // Sprung mit nur 2 Windwerten (0.00 am Tisch, -0.40 bei Landung)
    engine.pushTick({ jumperKey: "10:A", timestampMs: t0, windAvgMs: 0.0, hasTakeoffSpeed: true, hasLanded: false });
    const snap2 = engine.pushTick({ jumperKey: "10:A", timestampMs: t0 + 3800, windAvgMs: -0.4, hasTakeoffSpeed: true, hasLanded: true });
    expect(snap2.hasLiveZoneReconstruction).toBe(true);
    expect(snap2.zones.every((z) => z.speedMs !== null)).toBe(true);

    // Sprung mit konstantem Wind (-0.50 über den gesamten Hang)
    engine.pushTick({ jumperKey: "11:B", timestampMs: t0 + 20000, windAvgMs: -0.5, hasTakeoffSpeed: true, hasLanded: false });
    engine.pushTick({ jumperKey: "11:B", timestampMs: t0 + 21200, windAvgMs: -0.5, hasTakeoffSpeed: true, hasLanded: false });
    engine.pushTick({ jumperKey: "11:B", timestampMs: t0 + 22600, windAvgMs: -0.5, hasTakeoffSpeed: true, hasLanded: false });
    engine.pushTick({ jumperKey: "11:B", timestampMs: t0 + 24000, windAvgMs: -0.5, hasTakeoffSpeed: true, hasLanded: true });
    const snapSteady = engine.pushTick({ jumperKey: "11:B", timestampMs: t0 + 26000, windAvgMs: -0.5, hasTakeoffSpeed: true, hasLanded: true });
    expect(snapSteady.phase).toBe("landed");
    expect(snapSteady.hasLiveZoneReconstruction).toBe(true);
    expect(snapSteady.zones.every((z) => z.speedMs === -0.5)).toBe(true);
  });
});
