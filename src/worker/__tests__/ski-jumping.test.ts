import { describe, expect, it } from "vitest";
import { matchHillProfile, SKI_JUMPING_HILLS } from "../../shared/hills";
import {
  buildHillWindSensors,
  parseFollowPdaHtml,
  parseLiveXmlVersion,
  parseResultsPdaHtml,
} from "../sports/ski-jumping";

describe("FIS Ski Jumping live parsers", () => {
  it("parses live.xml version and active flag", () => {
    const finishedXml =
      '<lt>a:3:{s:4:"live";a:4:{i:0;i:5;i:1;i:2708;i:2;s:2:"jp";i:3;i:1586;}s:5:"round";a:1:{i:0;s:0:"";}s:5:"runno";a:1:{i:0;i:2;}}</lt>';
    expect(parseLiveXmlVersion(finishedXml)).toEqual({
      version: 2708,
      isLiveActive: false,
    });

    const activeXml =
      '<lt>a:3:{s:4:"live";a:4:{i:0;i:2;i:1;i:3112;i:2;s:2:"jp";i:3;i:1586;}}</lt>';
    expect(parseLiveXmlVersion(activeXml)).toEqual({
      version: 3112,
      isLiveActive: true,
    });
  });

  it("parses real Wisla results-pda-99 row with speed, wind, gate, judge and total points", () => {
    const sampleHtml = `
      <ul class="jp">
        <li class="tableheader"><div class="col_rank">Rk</div></li>
        <li>
          <div class="col_rank">1</div>
          <div class="col_previous_rank"><span class="arrow up"></span><span>2</span></div>
          <div class="col_bib bib_">19</div>
          <div class="col_name col_athlete"><span class="name"><span class="bold">WESTMAN</span> Frida</span></div>
          <div class="col_nsa col_flag SWE"><span class="flag-label">SWE</span></div>
          <div class="round1 currentround2">
            <div class="col_subpoints">127.5</div>
            <div class="col_subpoints">134.8</div>
            <div class="col_rank_rd">3</div>
          </div>
          <div class="col_subpoints currentround2">90.1</div>
          <div class="col_subpoints currentround2">0.92</div>
          <div class="col_subpoints currentround2">-9.9</div>
          <div class="col_subpoints currentround2">19</div>
          <div class="col_subpoints currentround2">10.9</div>
          <div class="col_subpoints currentround2">46.5</div>
          <div class="col_subpoints distance_points currentround2">77.1</div>
          <div class="col_subpoints col_rounddistance currentround2">129.5</div>
          <div class="col_subpoints col_roundpoints currentround2">124.6</div>
          <div class="col_points">259.4</div>
          <div class="col_pointsdiff">0.0</div>
        </li>
      </ul>
    `;

    const rows = parseResultsPdaHtml(sampleHtml);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      rank: 1,
      prevRank: 2,
      bib: 19,
      name: "Frida Westman",
      nation: "SWE",
      r1Dist: 127.5,
      r1Pts: 134.8,
      r1Rank: 3,
      r2Dist: 129.5,
      r2Pts: 124.6,
      speedKmh: 90.1,
      windMs: 0.92,
      windComp: -9.9,
      gate: 19,
      gateComp: 10.9,
      judgePts: 46.5,
      distPts: 77.1,
      totalPts: 259.4,
      diff: 0,
    });
  });

  it("parses follow-pda live jumper state including start light, gate, and to-beat", () => {
    const followHtml = `
      <div class="follow-table">
        <div class="col_bib bib_green">45</div>
        <div class="col_jumper"><span class="bold">EMBACHER</span> Stephan</div>
        <span class="flag-label">AUT</span>
        <div class="col_gate">15</div>
        <div class="col_tobeat">136.5</div>
      </div>
    `;
    const state = parseFollowPdaHtml(followHtml);
    expect(state).not.toBeNull();
    expect(state?.light).toBe("green");
    expect(state?.bib).toBe(45);
    expect(state?.name).toBe("Stephan Embacher");
    expect(state?.nation).toBe("AUT");
    expect(state?.gate).toBe(15);
    expect(state?.toBeatMeters).toBe(136.5);
  });

  it("builds 5 hill wind sensors with direction classification", () => {
    const head = buildHillWindSensors(0.85);
    expect(head).toHaveLength(5);
    expect(head[0].direction).toBe("headwind");
    expect(head[0].isEstimated).toBe(true);

    const explicit = buildHillWindSensors(0, [0.5, -0.4, 0.05, 0.9, -0.6]);
    expect(explicit[0].isEstimated).toBe(false);
    expect(explicit[1].direction).toBe("tailwind");
    expect(explicit[2].direction).toBe("calm");
  });

  it("matches all major World Cup / Four Hills / Ski Flying hills by venue name", () => {
    expect(SKI_JUMPING_HILLS.length).toBeGreaterThanOrEqual(20);
    expect(matchHillProfile("Innsbruck (AUT)").towerStyle).toBe("bergisel");
    expect(matchHillProfile("Garmisch-Partenkirchen (GER)").towerStyle).toBe("garmisch");
    expect(matchHillProfile("Oslo (NOR)").towerStyle).toBe("holmenkollen");
    expect(matchHillProfile("Planica (SLO)").isSkiFlying).toBe(true);
    expect(matchHillProfile("Zhangjiakou (CHN)").towerStyle).toBe("snow-ruyi");
    expect(matchHillProfile("Wisla (POL)").hasBridgeOutrun).toBe(true);
  });
});
