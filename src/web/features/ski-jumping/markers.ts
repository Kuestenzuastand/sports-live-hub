import { useCallback, useEffect, useState } from "react";
import { normalizeAthleteKey } from "./analytics";

export interface JumperMarker {
  isFavorite?: boolean;
  /** Frei wählbare Hex-Farbe für andere markierte Springer (z. B. #f43f5e, #38bdf8) */
  color?: string;
  /** Optionales kurzes Etikett (z. B. "Rivale", "ÖSV", "Tippspiel") */
  label?: string;
}

export type JumperMarkerMap = Record<string, JumperMarker>;

const STORAGE_KEY = "sports-live-hub:sj-markers:v1";

export const MARKER_COLOR_PRESETS = [
  { hex: "#38bdf8", name: "Cyan" },
  { hex: "#22c55e", name: "Grün" },
  { hex: "#f43f5e", name: "Pink/Rot" },
  { hex: "#fb923c", name: "Orange" },
  { hex: "#c084fc", name: "Lila" },
  { hex: "#2dd4bf", name: "Türkis" },
  { hex: "#facc15", name: "Gold" },
];

function loadInitialMarkers(): JumperMarkerMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as JumperMarkerMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function useJumperMarkers() {
  const [markers, setMarkers] = useState<JumperMarkerMap>(() => loadInitialMarkers());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(markers));
    } catch {
      // Storage voll oder privat
    }
  }, [markers]);

  const getMarker = useCallback(
    (name: string): JumperMarker | undefined => markers[normalizeAthleteKey(name)],
    [markers],
  );

  const toggleFavorite = useCallback((name: string) => {
    const key = normalizeAthleteKey(name);
    setMarkers((prev) => {
      const cur = prev[key] ?? {};
      const nextFav = !cur.isFavorite;
      if (!nextFav && !cur.color) {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      }
      return { ...prev, [key]: { ...cur, isFavorite: nextFav } };
    });
  }, []);

  const setCustomColor = useCallback((name: string, color: string | null, label?: string) => {
    const key = normalizeAthleteKey(name);
    setMarkers((prev) => {
      const cur = prev[key] ?? {};
      if (!color) {
        if (!cur.isFavorite) {
          const copy = { ...prev };
          delete copy[key];
          return copy;
        }
        return { ...prev, [key]: { isFavorite: cur.isFavorite } };
      }
      return {
        ...prev,
        [key]: {
          ...cur,
          color,
          label: label !== undefined ? label.trim() : cur.label,
        },
      };
    });
  }, []);

  const clearAllMarkers = useCallback(() => setMarkers({}), []);

  return {
    markers,
    getMarker,
    toggleFavorite,
    setCustomColor,
    clearAllMarkers,
  };
}
