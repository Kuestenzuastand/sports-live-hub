export type SportId = "ski-jumping" | "formula1";

export interface SportModuleMeta {
  id: SportId;
  name: string;
  shortName: string;
  icon: string;
  tagline: string;
}

export const SPORT_MODULES: SportModuleMeta[] = [
  {
    id: "ski-jumping",
    name: "Skispringen",
    shortName: "Skispringen",
    icon: "🎿",
    tagline: "FIS Live-Telemetrie · Schanze · Windmesser · Gate · To-Beat",
  },
  {
    id: "formula1",
    name: "Formel 1",
    shortName: "Formel 1",
    icon: "🏎️",
    tagline: "Pit Wall · Minisektoren · Runden-Telemetrie · Strategie & Undercut",
  },
];
