"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import cropsCatalog from "@/data/crops.json";
import locations from "@/data/locations.json";

export const CROP_OPTIONS = cropsCatalog.map((item) => ({
  value: item.crop,
  label: `${item.emoji} ${item.crop}`,
  emoji: item.emoji,
}));

export const SOIL_OPTIONS = ["Alluvial", "Black", "Red", "Sandy", "Clay"];
export const SEASON_OPTIONS = ["Rabi", "Kharif", "Zaid"];

export function getCropEmoji(cropName) {
  const target = String(cropName || "").trim().toLowerCase();
  if (!target) return "🌱";

  const exact = CROP_OPTIONS.find((c) => c.value.toLowerCase() === target);
  if (exact) return exact.emoji;

  if (target.includes("paddy") || target.includes("basmati") || target.includes("rice")) return "🍚";
  if (target.includes("soy")) return "🌱";
  if (target.includes("gram") || target.includes("chana")) return "🫘";
  if (target.includes("kapas") || target.includes("narma") || target.includes("cotton")) return "☁️";
  if (target.includes("sarson") || target.includes("rapeseed") || target.includes("mustard")) return "🌼";
  if (target.includes("sweet potato")) return "🍠";

  const partial = CROP_OPTIONS.find((c) => target.includes(c.value.toLowerCase()));
  return partial ? partial.emoji : "🌱";
}

const DEFAULT_FARM = {
  state: "Punjab",
  district: "Ludhiana",
  crop: "Wheat",
  soilType: "Alluvial",
  season: "Rabi",
  landAcres: "8.5",
};

const FarmContext = createContext(null);

export function FarmProvider({ children }) {
  const [farm, setFarm] = useState(DEFAULT_FARM);
  // Tracks whether the farmer has actively saved/selected farm details
  const [hasSavedFarm, setHasSavedFarm] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [watchlist, setWatchlist] = useState([]);
  const [profileUser, setProfileUser] = useState(null);
  // In-memory client caches keep tab switching across /dashboard, /trends, /insights and /planner instant (0ms)
  const dashboardCacheRef = useRef(new Map());
  const trendsCacheRef = useRef(new Map());
  const insightsCacheRef = useRef(new Map());
  const plannerCacheRef = useRef(new Map());

  const refreshProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/profile", { cache: "no-store" });
      if (!res.ok) {
        setProfileUser(null);
        setWatchlist([]);
        return;
      }
      const json = await res.json();
      const user = json?.user || null;
      setProfileUser(user);
      setWatchlist(Array.isArray(user?.watchlist) ? user.watchlist : []);

      const fp = user?.farmProfile;
      if (fp?.state && locations[fp.state]) {
        const validDistrict = locations[fp.state].includes(fp.district)
          ? fp.district
          : locations[fp.state][0];
        setFarm((prev) => ({
          state: fp.state,
          district: validDistrict,
          crop: fp.crop || prev.crop,
          soilType: fp.soilType || prev.soilType,
          season: fp.season || prev.season,
          landAcres: fp.landAcres || prev.landAcres,
        }));
        setHasSavedFarm(true);
      }
    } catch {
      // Non-blocking profile sync
    } finally {
      setProfileLoaded(true);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      refreshProfile();
    }, 0);
    window.addEventListener("krishi-auth-changed", refreshProfile);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("krishi-auth-changed", refreshProfile);
    };
  }, [refreshProfile]);

  return (
    <FarmContext.Provider
      value={{
        farm,
        setFarm,
        hasSavedFarm,
        setHasSavedFarm,
        profileLoaded,
        watchlist,
        setWatchlist,
        profileUser,
        refreshProfile,
        dashboardCacheRef,
        trendsCacheRef,
        insightsCacheRef,
        plannerCacheRef,
      }}
    >
      {children}
    </FarmContext.Provider>
  );
}

export function useFarm() {
  const ctx = useContext(FarmContext);
  if (!ctx) {
    throw new Error("useFarm must be used inside a FarmProvider");
  }
  return ctx;
}
