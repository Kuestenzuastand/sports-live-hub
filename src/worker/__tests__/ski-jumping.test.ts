import { describe, expect, it } from "vitest";
import { matchHillProfile, SKI_JUMPING_HILLS } from "../../shared/hills";
import {
  buildHillWindSensors,
  extractFisCodexFromHtml,
  extractJudgeScores,
  parseFisAthleteBiographyHtml,
  parseFisCupStandingsHtml,
  parseFollowPdaHtml,
  parseLiveXmlVersion,
  parseResultsPdaHtml,
  parseRssNewsXml,
  parseStartlistPdaHtml,
  resolveBaseEventStatus,
} from "../sports/ski-jumping";

describe("FIS Ski Jumping live parsers", () => {
  it("parses live.xml version, active flag, and Last-Modified freshness", () => {
    const now = Date.parse("2026-12-11T16:03:18Z");
    const finishedXml =
      '<lt>a:3:{s:4:"live";a:4:{i:0;i:5;i:1;i:2708;i:2;s:2:"jp";i:3;i:1586;}s:5:"round";a:1:{i:0;s:0:"";}s:5:"runno";a:1:{i:0;i:2;}}</lt>';
    expect(parseLiveXmlVersion(finishedXml, Date.parse("2026-12-04T16:00:00Z"), now)).toEqual({
      version: 2708,
      isLiveActive: false,
    });

    // Live-Update vor 26 Sekunden (auch bei Flag 5 z. B. in der Pause vor DG 2!)
    expect(parseLiveXmlVersion(finishedXml, Date.parse("2026-12-11T16:02:52Z"), now)).toEqual({
      version: 2708,
      isLiveActive: true,
    });

    const activeXml =
      '<lt>a:3:{s:4:"live";a:4:{i:0;i:2;i:1;i:3112;i:2;s:2:"jp";i:3;i:1586;}}</lt>';
    expect(parseLiveXmlVersion(activeXml)).toEqual({
      version: 3112,
      isLiveActive: true,
    });
  });

  it("parses FIS Team results-pda-99 and Team startlist bibs (12-1)", () => {
    const teamHtml = `
      <ul class="jp team">
        <li class="tableheader team"><div class="col_rank">Rk</div></li>
        <li id="re_id_cumul_769" class="AUT">
          <div class="col_rank">1</div>
          <div class="col_name col_athlete"><span class="name"><span class="bold"> AUSTRIA</span></span></div>
          <div class="col_nsa col_flag AUT"><span class="flag-label">AUT</span></div>
          <div class="col_jumps">4/8</div>
          <div class="col_points">527.8</div>
          <div class="col_pointsdiff"></div>
        </li>
      </ul>
    `;
    const teamRows = parseResultsPdaHtml(teamHtml);
    expect(teamRows).toHaveLength(1);
    expect(teamRows[0]).toMatchObject({ rank: 1, name: "Austria", nation: "AUT", totalPts: 527.8 });

    const teamStartlist = `
      <ul class="jp team">
        <li class="tableheader">Header</li>
        <li><div class="col_bib">12-1</div><div class="col_name"><span class="bold">NAZARENKO</span> Svyatoslav</div><span class="flag-label">KAZ</span><div class="col_result">Finished</div></li>
        <li><div class="col_bib">6-1</div><div class="col_name"><span class="bold">GEIGER</span> Karl</div><span class="flag-label">GER</span><div class="col_result"></div></li>
      </ul>
    `;
    const next = parseStartlistPdaHtml(teamStartlist);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ bib: 61, name: "Karl Geiger", nation: "GER" });

    const judges = extractJudgeScores(
      {
        "1": { order: 1, rate: 17.5, discard: true },
        "2": { order: 2, rate: 18.0 },
        "3": { order: 3, rate: 18.5, discard: true },
        "4": { order: 4, rate: 18.0 },
        "5": { order: 5, rate: 18.0 },
      },
      { "1": { nation: "ger" }, "2": { nation: "fin" }, "3": { nation: "nor" }, "4": { nation: "slo" }, "5": { nation: "aut" } },
    );
    expect(judges).toHaveLength(5);
    expect(judges[0]).toEqual({ order: 1, nation: "GER", score: 17.5, discarded: true });
    expect(judges[2]).toEqual({ order: 3, nation: "NOR", score: 18.5, discarded: true });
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

    // Echtes Live-FIS follow-pda.htm mit Header ("Name"), Next-Zeile und aktuellem Springer (SVG) + subresult
    const realLiveFollow = `
      <ul class="currentheader run2"><li class="next"><div class="col_bib"><span class="header">Bib</span></div><div class="col_name"><span class="header">Name</span></div></li></ul>
      <div class="currentcontent" id="currentresult">
        <ul>
          <li class="next USA"><div class="col_next">Next</div><div class="col_bib">9-2</div><div class="col_name col_athlete"><span class="name"><span class="bold">BICKNER</span> Kevin</span></div><span class="flag-label">USA</span></li>
          <li class="next SLO"><div class="col_next"><svg></svg></div><div class="col_bib">4-2</div><div class="col_name col_athlete"><span class="name"><span class="bold">SIMNIC</span> Urban</span></div><span class="flag-label">SLO</span></li>
          <li class="next"><div class="col_next">To beat</div><div class="col_tobeat">120.0</div><div class="startlight red"></div></li>
        </ul>
      </div>
      <div class="currentcontent subresult SLO">
        <ul><li><div class="col_subpoints">90.0</div><div class="col_subpoints">-0.43</div><div class="col_subpoints col_gate">9</div><div class="col_subpoints col_comp">7.0/0.0</div><div class="col_subpoints">126.5</div></li></ul>
      </div>
    `;
    const liveState = parseFollowPdaHtml(realLiveFollow);
    expect(liveState).toMatchObject({
      bib: 42,
      name: "Urban Simnic",
      nation: "SLO",
      light: "red",
      gate: 9,
      toBeatMeters: 120.0,
      speedKmh: 90.0,
      windMs: -0.43,
      windComp: 7.0,
      lastDistM: 126.5,
    });

    // Wenn der Springer noch am Balken sitzt (keine Landung im subresult), bleibt lastDistM strikt null
    const beforeJumpFollow = realLiveFollow.replace(">126.5</div>", ">&nbsp;</div>");
    const beforeJumpState = parseFollowPdaHtml(beforeJumpFollow);
    expect(beforeJumpState?.toBeatMeters).toBe(120.0);
    expect(beforeJumpState?.lastDistM).toBeNull();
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

  it("extracts FIS codex from race HTML and normalizes base event status by time", () => {
    expect(
      extractFisCodexFromHtml('window.fisProperties = {"competitionCodex":21,"eventId":63027};'),
    ).toBe("0021");
    expect(extractFisCodexFromHtml('<span class="event-details__field">CODEX: 0011</span>')).toBe(
      "0011",
    );

    const now = Date.parse("2026-12-13T10:30:00Z"); // 11:30 CET
    // Zukünftiges Event (13:00 CET) bleibt IMMER "upcoming", selbst bei false-positive hasResults=true!
    expect(resolveBaseEventStatus("2026-12-13T12:00:00Z", "2026-12-13", true, now)).toBe("upcoming");
    // Gestriges Event wird IMMER "finished", selbst wenn Preset noch "upcoming" hatte!
    expect(resolveBaseEventStatus("2026-12-12T14:40:00Z", "2026-12-12", false, now)).toBe("finished");
  });

  it("parses full FIS World Cup standings with competitorId and athlete career results with 4HT/OWG/WSC tags", () => {
    const cupHtml = `
      <a class="table-row reset-padding" href="https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=JP&competitorid=229566&type=cups&cupcode=WC">
        <div class="container g-row">
          <div class="g-xs-10 justify-left bold align-xs-top">EMBACHER Stephan</div>
          <span class="country__name-short">AUT</span>
          <div class="g-xs-5 justify-right bold">1</div>
          <div class="pl-xs-1 g-xs-10 justify-right bold">554</div>
        </div>
      </a>
      <a class="table-row reset-padding" href="https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=JP&competitorid=155620&type=cups&cupcode=WC">
        <div class="container g-row">
          <div class="g-xs-10 justify-left bold align-xs-top">KOBAYASHI Ryoyu</div>
          <span class="country__name-short">JPN</span>
          <div class="g-xs-5 justify-right bold">12</div>
          <div class="pl-xs-1 g-xs-10 justify-right bold">180</div>
        </div>
      </a>
    `;
    const standings = parseFisCupStandingsHtml(cupHtml);
    expect(standings).toHaveLength(2);
    expect(standings[0]).toEqual({
      rank: 1,
      name: "Stephan Embacher",
      nation: "AUT",
      points: 554,
      competitorId: "229566",
    });

    const bioHtml = `
      <h1 class="athlete-profile__name">Ryoyu <span class="athlete-profile__lastname">KOBAYASHI</span></h1>
      <div class="athlete-profile__info-group">
        <div class="athlete-profile__team">TEAM ROY</div>
        <div class="athlete-profile__country">
          <div><span class="country__name-short">JPN</span><span class="country__name">Japan</span></div>
        </div>
      </div>
      <li id="FIS Code"><span class="profile-info__value">6288</span></li>
      <li id="Birthdate"><span class="profile-info__value hidden-xs">08-11-1996</span></li>
      <li id="Age"><span class="profile-info__value">30</span></li>
      <div class="table__body" id="results-body">
        <a class="table-row" href="https://www.fis-ski.com/DB/general/results.html?sectorcode=JP&competitorid=155620&raceid=7100">
          <div class="g-xs-4 g-sm-4 g-md-4 g-lg-4 justify-left">04-01-2026</div>
          <div class="g-md g-lg justify-left hidden-sm-down">Innsbruck</div>
          <span class="country__name-short">AUT</span>
          <div class="g-xs-24 justify-left hidden-sm-up">WC</div>
          <div class="g-md-5 g-lg-5 justify-left hidden-sm-down">World Cup</div>
          <div class="g-md-3 g-lg-3 justify-left hidden-sm-down">Individual</div>
          <div class="g-xs-24 g-sm g-md g-lg justify-right">1</div>
        </a>
        <a class="table-row" href="https://www.fis-ski.com/DB/general/results.html?sectorcode=JP&competitorid=155620&raceid=6900">
          <div class="g-xs-4 g-sm-4 g-md-4 g-lg-4 justify-left">12-02-2022</div>
          <div class="g-md g-lg justify-left hidden-sm-down">Beijing</div>
          <span class="country__name-short">CHN</span>
          <div class="g-xs-24 justify-left hidden-sm-up">OWG</div>
          <div class="g-md-5 g-lg-5 justify-left hidden-sm-down">Olympic Winter Games</div>
          <div class="g-md-3 g-lg-3 justify-left hidden-sm-down">Large Hill</div>
          <div class="g-xs-24 g-sm g-md g-lg justify-right">2</div>
        </a>
      </div>
    `;
    const career = parseFisAthleteBiographyHtml("155620", bioHtml);
    expect(career.name).toBe("Ryoyu Kobayashi");
    expect(career.nation).toBe("JPN");
    expect(career.club).toBe("TEAM ROY");
    expect(career.fisCode).toBe("6288");
    expect(career.age).toBe(30);
    expect(career.results).toHaveLength(2);
    expect(career.results[0]).toMatchObject({
      date: "2026-01-04",
      season: "2025/26",
      place: "Innsbruck",
      categoryCode: "WC",
      position: 1,
      isFourHills: true,
    });
    expect(career.results[1]).toMatchObject({
      date: "2022-02-12",
      season: "2021/22",
      categoryCode: "OWG",
      position: 2,
      isFourHills: false,
    });
  });

  it("parses DSQ/DNS status + reason from results-pda and parses German RSS news feeds", () => {
    const dsqHtml = `
      <ul class="jp">
        <li class="tableheader"><div class="col_rank">Rk</div></li>
        <li class="dsq">
          <div class="col_rank">DSQ</div>
          <div class="col_bib">33</div>
          <div class="col_name col_athlete"><span class="name"><span class="bold">LINDVIK</span> Marius</span></div>
          <div class="col_nsa col_flag NOR"><span class="flag-label">NOR</span></div>
          <div class="col_reason">SCE 4 Suit (crotch)</div>
        </li>
        <li class="dns">
          <div class="col_rank">DNS</div>
          <div class="col_bib">12</div>
          <div class="col_name col_athlete"><span class="name"><span class="bold">KUBACKI</span> Dawid</span></div>
          <div class="col_nsa col_flag POL"><span class="flag-label">POL</span></div>
        </li>
      </ul>
    `;
    const rows = parseResultsPdaHtml(dsqHtml);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      bib: 33,
      name: "Marius Lindvik",
      nation: "NOR",
      status: "dsq",
      statusReason: "SCE 4 Suit (crotch)",
    });
    expect(rows[1]).toMatchObject({
      bib: 12,
      name: "Dawid Kubacki",
      nation: "POL",
      status: "dns",
    });

    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title><![CDATA[Tschofenig gewinnt Generalprobe in Engelberg]]></title>
          <link>https://berkutschi.com/de/front/news/12345</link>
          <pubDate>Thu, 17 Dec 2026 17:15:00 +0100</pubDate>
          <description><![CDATA[<p>Starker Auftakt auf der Gross-Titlis-Schanze.</p>]]></description>
        </item>
      </channel></rss>
    `;
    const news = parseRssNewsXml(rssXml, "Berkutschi");
    expect(news).toHaveLength(1);
    expect(news[0]).toMatchObject({
      title: "Tschofenig gewinnt Generalprobe in Engelberg",
      source: "Berkutschi",
      summary: "Starker Auftakt auf der Gross-Titlis-Schanze.",
    });
  });
});
