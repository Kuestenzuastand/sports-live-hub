import { useCallback, useEffect, useState } from "react";
import type { JumperMarker } from "../ski-jumping/markers";

export type F1DriverMarker = JumperMarker;
export type F1DriverMarkerMap = Record<string, F1DriverMarker>;

const STORAGE_KEY = "sports-live-hub:f1-markers:v1";

function loadInitialF1Markers(): F1DriverMarkerMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as F1DriverMarkerMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function useF1DriverMarkers() {
  const [markers, setMarkers] = useState<F1DriverMarkerMap>(() => loadInitialF1Markers());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(markers));
    } catch {
      // Ignore storage full
    }
  }, [markers]);

  const getMarker = useCallback(
    (driverNumber: number): F1DriverMarker | undefined => markers[String(driverNumber)],
    [markers],
  );

  const toggleFavorite = useCallback((driverNumber: number) => {
    const key = String(driverNumber);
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

  const setCustomColor = useCallback(
    (driverNumber: number, color: string | null, label?: string) => {
      const key = String(driverNumber);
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
    },
    [],
  );

  const clearAllMarkers = useCallback(() => setMarkers({}), []);

  return {
    markers,
    getMarker,
    toggleFavorite,
    setCustomColor,
    clearAllMarkers,
  };
}
