export type HillTowerStyle =
  | "bergisel"
  | "garmisch"
  | "oberstdorf"
  | "bischofshofen"
  | "holmenkollen"
  | "flying-planica"
  | "flying-vikersund"
  | "willingen"
  | "titisee"
  | "engelberg"
  | "wisla"
  | "zakopane"
  | "twin-lillehammer"
  | "ruka"
  | "triple-lahti"
  | "sapporo"
  | "twin-lakeplacid"
  | "twin-falun"
  | "snow-ruyi"
  | "twin-predazzo"
  | "normal-forest"
  | "normal-arena";

export type HillBackdropStyle =
  | "alps-sharp"
  | "alps-wide"
  | "forest"
  | "aurora"
  | "stadium"
  | "city-night"
  | "dolomites";

export interface SkiJumpingHillProfile {
  id: string;
  place: string;
  country: string;
  hillName: string;
  hillSize: number;
  kPoint: number;
  recordMeters: number;
  recordHolder: string;
  isSkiFlying: boolean;
  hasWindNets: boolean;
  hasBridgeOutrun?: boolean;
  towerStyle: HillTowerStyle;
  backdrop: HillBackdropStyle;
  accentColor: string;
  matchKeywords: string[];
}

export const SKI_JUMPING_HILLS: SkiJumpingHillProfile[] = [
  {
    id: "innsbruck",
    place: "Innsbruck",
    country: "AUT",
    hillName: "Bergiselschanze (Zaha-Hadid-Turm)",
    hillSize: 128,
    kPoint: 120,
    recordMeters: 138.0,
    recordHolder: "M. Hayböck",
    isSkiFlying: false,
    hasWindNets: false,
    towerStyle: "bergisel",
    backdrop: "alps-sharp",
    accentColor: "#38bdf8",
    matchKeywords: ["innsbruck", "bergisel"],
  },
  {
    id: "garmisch",
    place: "Garmisch-Partenkirchen",
    country: "GER",
    hillName: "Große Olympiaschanze",
    hillSize: 142,
    kPoint: 125,
    recordMeters: 145.0,
    recordHolder: "M. Hayböck",
    isSkiFlying: false,
    hasWindNets: false,
    towerStyle: "garmisch",
    backdrop: "alps-sharp",
    accentColor: "#60a5fa",
    matchKeywords: ["garmisch", "partenkirchen"],
  },
  {
    id: "oberstdorf",
    place: "Oberstdorf",
    country: "GER",
    hillName: "Schattenbergschanze (Orlen Arena)",
    hillSize: 137,
    kPoint: 120,
    recordMeters: 143.5,
    recordHolder: "S. Pettersen",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "oberstdorf",
    backdrop: "alps-wide",
    accentColor: "#38bdf8",
    matchKeywords: ["oberstdorf", "schattenberg"],
  },
  {
    id: "bischofshofen",
    place: "Bischofshofen",
    country: "AUT",
    hillName: "Paul-Außerleitner-Schanze",
    hillSize: 142,
    kPoint: 125,
    recordMeters: 145.0,
    recordHolder: "D. Kubacki",
    isSkiFlying: false,
    hasWindNets: false,
    towerStyle: "bischofshofen",
    backdrop: "alps-wide",
    accentColor: "#f87171",
    matchKeywords: ["bischofshofen"],
  },
  {
    id: "oslo",
    place: "Oslo",
    country: "NOR",
    hillName: "Holmenkollbakken",
    hillSize: 134,
    kPoint: 120,
    recordMeters: 144.0,
    recordHolder: "R. Johansson",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "holmenkollen",
    backdrop: "city-night",
    accentColor: "#60a5fa",
    matchKeywords: ["oslo", "holmenkollen"],
  },
  {
    id: "planica",
    place: "Planica",
    country: "SLO",
    hillName: "Letalnica bratov Gorišek (Skiflugschanze)",
    hillSize: 240,
    kPoint: 200,
    recordMeters: 254.5,
    recordHolder: "D. Prevc",
    isSkiFlying: true,
    hasWindNets: true,
    towerStyle: "flying-planica",
    backdrop: "alps-sharp",
    accentColor: "#22c55e",
    matchKeywords: ["planica", "letalnica"],
  },
  {
    id: "vikersund",
    place: "Vikersund",
    country: "NOR",
    hillName: "Vikersundbakken (Skiflugschanze)",
    hillSize: 240,
    kPoint: 200,
    recordMeters: 253.5,
    recordHolder: "S. Kraft",
    isSkiFlying: true,
    hasWindNets: true,
    towerStyle: "flying-vikersund",
    backdrop: "forest",
    accentColor: "#38bdf8",
    matchKeywords: ["vikersund"],
  },
  {
    id: "willingen",
    place: "Willingen",
    country: "GER",
    hillName: "Mühlenkopfschanze (Adlerhorst)",
    hillSize: 147,
    kPoint: 130,
    recordMeters: 155.5,
    recordHolder: "J. A. Forfang",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "willingen",
    backdrop: "forest",
    accentColor: "#facc15",
    matchKeywords: ["willingen", "muehlenkopf"],
  },
  {
    id: "titisee",
    place: "Titisee-Neustadt",
    country: "GER",
    hillName: "Hochfirstschanze (Schwarzwald)",
    hillSize: 142,
    kPoint: 125,
    recordMeters: 148.0,
    recordHolder: "D. Prevc",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "titisee",
    backdrop: "forest",
    accentColor: "#34d399",
    matchKeywords: ["titisee", "neustadt", "hochfirst"],
  },
  {
    id: "engelberg",
    place: "Engelberg",
    country: "SUI",
    hillName: "Gross-Titlis-Schanze",
    hillSize: 140,
    kPoint: 125,
    recordMeters: 144.0,
    recordHolder: "D. Prevc / R. Kobayashi",
    isSkiFlying: false,
    hasWindNets: false,
    towerStyle: "engelberg",
    backdrop: "alps-sharp",
    accentColor: "#ef4444",
    matchKeywords: ["engelberg", "titlis"],
  },
  {
    id: "wisla",
    place: "Wisla",
    country: "POL",
    hillName: "Malinka (im. Adama Małysza)",
    hillSize: 134,
    kPoint: 120,
    recordMeters: 144.5,
    recordHolder: "A. Wellinger",
    isSkiFlying: false,
    hasWindNets: true,
    hasBridgeOutrun: true,
    towerStyle: "wisla",
    backdrop: "forest",
    accentColor: "#f43f5e",
    matchKeywords: ["wisla", "wisła", "malinka"],
  },
  {
    id: "zakopane",
    place: "Zakopane",
    country: "POL",
    hillName: "Wielka Krokiew",
    hillSize: 140,
    kPoint: 125,
    recordMeters: 147.0,
    recordHolder: "Y. Sato",
    isSkiFlying: false,
    hasWindNets: false,
    towerStyle: "zakopane",
    backdrop: "alps-sharp",
    accentColor: "#f43f5e",
    matchKeywords: ["zakopane", "krokiew"],
  },
  {
    id: "lillehammer",
    place: "Lillehammer",
    country: "NOR",
    hillName: "Lysgårdsbakkene (Doppelschanze)",
    hillSize: 140,
    kPoint: 123,
    recordMeters: 146.0,
    recordHolder: "S. Ammann / M. Eisenbichler",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "twin-lillehammer",
    backdrop: "forest",
    accentColor: "#38bdf8",
    matchKeywords: ["lillehammer", "lysgards"],
  },
  {
    id: "ruka",
    place: "Ruka",
    country: "FIN",
    hillName: "Rukatunturi (Polarlicht-Arena)",
    hillSize: 142,
    kPoint: 120,
    recordMeters: 150.5,
    recordHolder: "H. E. Granerud",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "ruka",
    backdrop: "aurora",
    accentColor: "#2dd4bf",
    matchKeywords: ["ruka", "kuusamo"],
  },
  {
    id: "lahti",
    place: "Lahti",
    country: "FIN",
    hillName: "Salpausselkä (3-Schanzen-Anlage)",
    hillSize: 130,
    kPoint: 116,
    recordMeters: 138.0,
    recordHolder: "J. A. Forfang",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "triple-lahti",
    backdrop: "stadium",
    accentColor: "#60a5fa",
    matchKeywords: ["lahti", "salpaussel"],
  },
  {
    id: "sapporo",
    place: "Sapporo",
    country: "JPN",
    hillName: "Okurayama",
    hillSize: 137,
    kPoint: 123,
    recordMeters: 148.5,
    recordHolder: "K. Stoch",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "sapporo",
    backdrop: "city-night",
    accentColor: "#f472b6",
    matchKeywords: ["sapporo", "okurayama"],
  },
  {
    id: "zao",
    place: "Zao",
    country: "JPN",
    hillName: "Yamagata Zao (Normalschanze)",
    hillSize: 102,
    kPoint: 95,
    recordMeters: 106.0,
    recordHolder: "S. Takanashi",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "normal-forest",
    backdrop: "forest",
    accentColor: "#f472b6",
    matchKeywords: ["zao", "yamagata"],
  },
  {
    id: "lake-placid",
    place: "Lake Placid",
    country: "USA",
    hillName: "MacKenzie Intervale (Doppelturm)",
    hillSize: 128,
    kPoint: 115,
    recordMeters: 136.0,
    recordHolder: "R. Kobayashi",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "twin-lakeplacid",
    backdrop: "forest",
    accentColor: "#60a5fa",
    matchKeywords: ["lake placid", "placid"],
  },
  {
    id: "falun",
    place: "Falun",
    country: "SWE",
    hillName: "Lugnet (WM 2027 Doppelschanze)",
    hillSize: 134,
    kPoint: 120,
    recordMeters: 135.5,
    recordHolder: "S. Freund",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "twin-falun",
    backdrop: "stadium",
    accentColor: "#facc15",
    matchKeywords: ["falun", "lugnet"],
  },
  {
    id: "zhangjiakou",
    place: "Zhangjiakou",
    country: "CHN",
    hillName: "Snow Ruyi (Olympia-Schanze)",
    hillSize: 140,
    kPoint: 125,
    recordMeters: 142.0,
    recordHolder: "R. Kobayashi",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "snow-ruyi",
    backdrop: "alps-wide",
    accentColor: "#fbbf24",
    matchKeywords: ["zhangjiakou", "ruyi"],
  },
  {
    id: "predazzo",
    place: "Predazzo",
    country: "ITA",
    hillName: "Trampolino Giuseppe Dal Ben (Olympia 2026)",
    hillSize: 143,
    kPoint: 128,
    recordMeters: 136.0,
    recordHolder: "A. Małysz",
    isSkiFlying: false,
    hasWindNets: true,
    towerStyle: "twin-predazzo",
    backdrop: "dolomites",
    accentColor: "#38bdf8",
    matchKeywords: ["predazzo", "val di fiemme", "cortina"],
  },
  {
    id: "hinzenbach",
    place: "Hinzenbach",
    country: "AUT",
    hillName: "Aigner-Schanze (Normalschanze)",
    hillSize: 90,
    kPoint: 85,
    recordMeters: 96.0,
    recordHolder: "G. Schlierenzauer",
    isSkiFlying: false,
    hasWindNets: false,
    towerStyle: "normal-arena",
    backdrop: "stadium",
    accentColor: "#f87171",
    matchKeywords: ["hinzenbach"],
  },
  {
    id: "villach",
    place: "Villach",
    country: "AUT",
    hillName: "Villacher Alpenarena (Normalschanze)",
    hillSize: 98,
    kPoint: 90,
    recordMeters: 100.0,
    recordHolder: "N. Prevc",
    isSkiFlying: false,
    hasWindNets: false,
    towerStyle: "normal-arena",
    backdrop: "alps-wide",
    accentColor: "#f87171",
    matchKeywords: ["villach"],
  },
  {
    id: "ljubno",
    place: "Ljubno",
    country: "SLO",
    hillName: "Savina Ski Jumping Center",
    hillSize: 94,
    kPoint: 85,
    recordMeters: 96.5,
    recordHolder: "N. Prevc",
    isSkiFlying: false,
    hasWindNets: false,
    towerStyle: "normal-forest",
    backdrop: "forest",
    accentColor: "#22c55e",
    matchKeywords: ["ljubno"],
  },
  {
    id: "kulm",
    place: "Bad Mitterndorf / Kulm",
    country: "AUT",
    hillName: "Kulm-Skiflugschanze (Tauplitz)",
    hillSize: 235,
    kPoint: 200,
    recordMeters: 244.0,
    recordHolder: "P. Prevc",
    isSkiFlying: true,
    hasWindNets: true,
    towerStyle: "flying-planica",
    backdrop: "alps-wide",
    accentColor: "#f87171",
    matchKeywords: ["kulm", "mitterndorf", "tauplitz"],
  },
  {
    id: "oberstdorf-flying",
    place: "Oberstdorf (Skifliegen)",
    country: "GER",
    hillName: "Heini-Klopfer-Skiflugschanze",
    hillSize: 235,
    kPoint: 200,
    recordMeters: 242.5,
    recordHolder: "D. Prevc",
    isSkiFlying: true,
    hasWindNets: true,
    towerStyle: "flying-vikersund",
    backdrop: "alps-sharp",
    accentColor: "#60a5fa",
    matchKeywords: ["heini-klopfer", "klopfer", "oberstdorf flying"],
  },
];

export interface HillTechnicalSpecs {
  meterValue: number;
  min95HsMeters: number;
  inrunLengthM: number;
  takeoffAngleDeg: number;
  gateFactorPtsPerM: number;
  headwindFactor: number;
  tailwindFactor: number;
  typicalTakeoffSpeedKmh: number;
  categoryLabel: string;
}

const KNOWN_HILL_SPECS: Record<string, Partial<HillTechnicalSpecs>> = {
  innsbruck: { inrunLengthM: 91.3, takeoffAngleDeg: 10.75, gateFactorPtsPerM: 7.0, headwindFactor: 9.9, tailwindFactor: 14.85, typicalTakeoffSpeedKmh: 89.5 },
  garmisch: { inrunLengthM: 103.5, takeoffAngleDeg: 11.0, gateFactorPtsPerM: 7.56, headwindFactor: 10.8, tailwindFactor: 16.2, typicalTakeoffSpeedKmh: 91.0 },
  oberstdorf: { inrunLengthM: 108.0, takeoffAngleDeg: 11.0, gateFactorPtsPerM: 7.4, headwindFactor: 10.8, tailwindFactor: 16.2, typicalTakeoffSpeedKmh: 90.8 },
  bischofshofen: { inrunLengthM: 118.5, takeoffAngleDeg: 11.0, gateFactorPtsPerM: 4.86, headwindFactor: 10.8, tailwindFactor: 16.2, typicalTakeoffSpeedKmh: 93.2 },
  planica: { inrunLengthM: 133.8, takeoffAngleDeg: 11.5, gateFactorPtsPerM: 8.64, headwindFactor: 14.4, tailwindFactor: 21.6, typicalTakeoffSpeedKmh: 102.5 },
  vikersund: { inrunLengthM: 134.0, takeoffAngleDeg: 11.0, gateFactorPtsPerM: 8.64, headwindFactor: 14.4, tailwindFactor: 21.6, typicalTakeoffSpeedKmh: 102.0 },
  kulm: { inrunLengthM: 121.4, takeoffAngleDeg: 11.0, gateFactorPtsPerM: 8.46, headwindFactor: 14.4, tailwindFactor: 21.6, typicalTakeoffSpeedKmh: 101.8 },
  "oberstdorf-flying": { inrunLengthM: 128.0, takeoffAngleDeg: 11.0, gateFactorPtsPerM: 8.46, headwindFactor: 14.4, tailwindFactor: 21.6, typicalTakeoffSpeedKmh: 101.5 },
  titisee: { inrunLengthM: 98.1, takeoffAngleDeg: 11.0, gateFactorPtsPerM: 7.67, headwindFactor: 10.8, tailwindFactor: 13.07, typicalTakeoffSpeedKmh: 91.5 },
  engelberg: { inrunLengthM: 103.5, takeoffAngleDeg: 10.5, gateFactorPtsPerM: 7.56, headwindFactor: 10.8, tailwindFactor: 16.2, typicalTakeoffSpeedKmh: 91.2 },
  willingen: { inrunLengthM: 107.0, takeoffAngleDeg: 11.0, gateFactorPtsPerM: 7.94, headwindFactor: 11.7, tailwindFactor: 17.55, typicalTakeoffSpeedKmh: 93.8 },
  oslo: { inrunLengthM: 96.95, takeoffAngleDeg: 11.0, gateFactorPtsPerM: 7.24, headwindFactor: 9.9, tailwindFactor: 14.85, typicalTakeoffSpeedKmh: 91.4 },
  wisla: { inrunLengthM: 91.5, takeoffAngleDeg: 10.5, gateFactorPtsPerM: 7.24, headwindFactor: 9.9, tailwindFactor: 14.85, typicalTakeoffSpeedKmh: 89.8 },
  zakopane: { inrunLengthM: 98.7, takeoffAngleDeg: 11.0, gateFactorPtsPerM: 7.56, headwindFactor: 10.8, tailwindFactor: 16.2, typicalTakeoffSpeedKmh: 91.0 },
};

export function getHillTechnicalSpecs(hill: SkiJumpingHillProfile): HillTechnicalSpecs {
  const isFlying = hill.isSkiFlying || hill.hillSize >= 200;
  const isNormal = hill.hillSize <= 112;
  const meterValue = isFlying ? 1.2 : isNormal ? 2.0 : 1.8;
  const defaults: HillTechnicalSpecs = {
    meterValue,
    min95HsMeters: Math.ceil(hill.hillSize * 0.95 * 2) / 2,
    inrunLengthM: isFlying ? 132.0 : isNormal ? 86.0 : 99.0,
    takeoffAngleDeg: isFlying ? 11.2 : isNormal ? 10.5 : 11.0,
    gateFactorPtsPerM: isFlying ? 8.64 : isNormal ? 6.5 : 7.45,
    headwindFactor: isFlying ? 14.4 : isNormal ? 8.0 : 10.8,
    tailwindFactor: isFlying ? 21.6 : isNormal ? 12.0 : 16.2,
    typicalTakeoffSpeedKmh: isFlying ? 102.0 : isNormal ? 86.5 : 91.0,
    categoryLabel: isFlying ? "Skiflugschanze" : isNormal ? "Normalschanze" : "Großschanze",
  };
  return { ...defaults, ...(KNOWN_HILL_SPECS[hill.id] ?? {}) };
}

export function matchHillProfile(
  placeText: string,
  fallbackHs?: number,
  fallbackK?: number,
): SkiJumpingHillProfile {
  const low = placeText.toLowerCase();
  if (low.includes("oberstdorf") && ((fallbackHs ?? 0) >= 200 || /flying|skiflug|klopfer/i.test(low))) {
    const flyingO = SKI_JUMPING_HILLS.find((h) => h.id === "oberstdorf-flying");
    if (flyingO) return flyingO;
  }
  const hit = SKI_JUMPING_HILLS.find((h) => h.matchKeywords.some((k) => low.includes(k)));
  if (hit) return hit;

  const hs = fallbackHs || 134;
  return {
    id: "generic",
    place: placeText || "FIS Schanze",
    country: "",
    hillName: `FIS Schanze HS${hs}`,
    hillSize: hs,
    kPoint: fallbackK || Math.round(hs * 0.89),
    recordMeters: hs + 6,
    recordHolder: "—",
    isSkiFlying: hs >= 200,
    hasWindNets: true,
    towerStyle: hs >= 200 ? "flying-planica" : hs <= 105 ? "normal-arena" : "oberstdorf",
    backdrop: "alps-wide",
    accentColor: "#38bdf8",
    matchKeywords: [],
  };
}
