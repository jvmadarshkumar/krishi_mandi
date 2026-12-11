/**
 * Shared geospatial helpers, APMC district coordinates, Haversine distance,
 * Nominatim geocoding, and OSRM road-routing utilities.
 */

export const STATE_CENTERS = {
  Punjab: { lat: 30.901, lng: 75.8573 },
  Haryana: { lat: 29.3909, lng: 76.9635 },
  "Uttar Pradesh": { lat: 26.8467, lng: 80.9462 },
  Rajasthan: { lat: 26.9124, lng: 75.7873 },
  "Madhya Pradesh": { lat: 23.2599, lng: 77.4126 },
  Maharashtra: { lat: 19.9975, lng: 73.7898 },
  Gujarat: { lat: 22.3072, lng: 73.1812 },
  "Andhra Pradesh": { lat: 16.5062, lng: 80.648 },
  Telangana: { lat: 17.385, lng: 78.4867 },
  Keralam: { lat: 10.8505, lng: 76.2711 },
  Kerala: { lat: 10.8505, lng: 76.2711 },
  Nagaland: { lat: 26.1584, lng: 94.5624 },
};

export const DISTRICT_COORDS = {
  // Punjab
  ludhiana: { lat: 30.901, lng: 75.8573, state: "Punjab" },
  amritsar: { lat: 31.634, lng: 74.8723, state: "Punjab" },
  bathinda: { lat: 30.211, lng: 74.9455, state: "Punjab" },
  jalandhar: { lat: 31.326, lng: 75.5762, state: "Punjab" },
  patiala: { lat: 30.3398, lng: 76.3869, state: "Punjab" },
  moga: { lat: 30.8165, lng: 75.1717, state: "Punjab" },
  sangrur: { lat: 30.2458, lng: 75.8421, state: "Punjab" },
  hoshiarpur: { lat: 31.5143, lng: 75.9115, state: "Punjab" },
  rayya: { lat: 31.5594, lng: 75.2633, state: "Punjab" },

  // Haryana
  karnal: { lat: 29.6857, lng: 76.9905, state: "Haryana" },
  kurukshetra: { lat: 29.9695, lng: 76.8783, state: "Haryana" },
  panipat: { lat: 29.3909, lng: 76.9635, state: "Haryana" },
  ambala: { lat: 30.3782, lng: 76.7767, state: "Haryana" },
  hisar: { lat: 29.1492, lng: 75.7217, state: "Haryana" },
  rohtak: { lat: 28.8955, lng: 76.6066, state: "Haryana" },
  sirsa: { lat: 29.5321, lng: 75.0318, state: "Haryana" },
  sonipat: { lat: 28.9931, lng: 77.0151, state: "Haryana" },

  // Uttar Pradesh
  agra: { lat: 27.1767, lng: 78.0081, state: "Uttar Pradesh" },
  lucknow: { lat: 26.8467, lng: 80.9462, state: "Uttar Pradesh" },
  kanpur: { lat: 26.4499, lng: 80.3319, state: "Uttar Pradesh" },
  varanasi: { lat: 25.3176, lng: 82.9739, state: "Uttar Pradesh" },
  meerut: { lat: 28.9845, lng: 77.7064, state: "Uttar Pradesh" },
  aligarh: { lat: 27.8974, lng: 78.088, state: "Uttar Pradesh" },
  bareilly: { lat: 28.367, lng: 79.4304, state: "Uttar Pradesh" },
  prayagraj: { lat: 25.4358, lng: 81.8463, state: "Uttar Pradesh" },

  // Rajasthan
  jaipur: { lat: 26.9124, lng: 75.7873, state: "Rajasthan" },
  alwar: { lat: 27.553, lng: 76.6346, state: "Rajasthan" },
  kota: { lat: 25.2138, lng: 75.8648, state: "Rajasthan" },
  bikaner: { lat: 28.0229, lng: 73.3119, state: "Rajasthan" },
  jodhpur: { lat: 26.2389, lng: 73.0243, state: "Rajasthan" },
  udaipur: { lat: 24.5854, lng: 73.7125, state: "Rajasthan" },
  "sri ganganagar": { lat: 29.9038, lng: 73.8772, state: "Rajasthan" },
  sikar: { lat: 27.6094, lng: 75.1398, state: "Rajasthan" },

  // Madhya Pradesh
  indore: { lat: 22.7196, lng: 75.8577, state: "Madhya Pradesh" },
  sehore: { lat: 23.203, lng: 77.0844, state: "Madhya Pradesh" },
  bhopal: { lat: 23.2599, lng: 77.4126, state: "Madhya Pradesh" },
  ujjain: { lat: 23.1765, lng: 75.7885, state: "Madhya Pradesh" },
  jabalpur: { lat: 23.1815, lng: 79.9864, state: "Madhya Pradesh" },
  gwalior: { lat: 26.2183, lng: 78.1828, state: "Madhya Pradesh" },
  sagar: { lat: 23.8388, lng: 78.7378, state: "Madhya Pradesh" },
  dewas: { lat: 22.9676, lng: 76.0534, state: "Madhya Pradesh" },

  // Maharashtra
  nashik: { lat: 19.9975, lng: 73.7898, state: "Maharashtra" },
  pune: { lat: 18.5204, lng: 73.8567, state: "Maharashtra" },
  nagpur: { lat: 21.1458, lng: 79.0882, state: "Maharashtra" },
  lasalgaon: { lat: 20.1436, lng: 74.2392, state: "Maharashtra" },
  ahmednagar: { lat: 19.0948, lng: 74.748, state: "Maharashtra" },
  solapur: { lat: 17.6599, lng: 75.9064, state: "Maharashtra" },
  kolhapur: { lat: 16.705, lng: 74.2433, state: "Maharashtra" },
  amravati: { lat: 20.932, lng: 77.7523, state: "Maharashtra" },

  // Gujarat
  ahmedabad: { lat: 23.0225, lng: 72.5714, state: "Gujarat" },
  rajkot: { lat: 22.3039, lng: 70.8022, state: "Gujarat" },
  surat: { lat: 21.1702, lng: 72.8311, state: "Gujarat" },
  vadodara: { lat: 22.3072, lng: 73.1812, state: "Gujarat" },
  junagadh: { lat: 21.5222, lng: 70.4579, state: "Gujarat" },
  mehsana: { lat: 23.588, lng: 72.3693, state: "Gujarat" },
  bhavnagar: { lat: 21.7645, lng: 72.1519, state: "Gujarat" },
  banaskantha: { lat: 24.1742, lng: 72.4383, state: "Gujarat" },
};

const geocodeCache = new Map();

/**
 * Deterministic tiny offset from market name so multiple mandis in the same district
 * render as distinct markers on the map instead of stacking on identical coordinates.
 */
function marketJitter(name) {
  let hash = 0;
  const str = String(name || "");
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  const latOffset = ((hash % 17) - 8) * 0.004;
  const lngOffset = (((hash >> 4) % 17) - 8) * 0.004;
  return { latOffset, lngOffset };
}

/**
 * Resolve approximate coordinates for a mandi/district/state using our catalog
 * with deterministic jitter for distinct mandis within the same district.
 */
export function resolveMandiCoordinates({ market = "", district = "", state = "" } = {}) {
  const cleanMarket = String(market || "").toLowerCase();
  const cleanDistrict = String(district || "").trim().toLowerCase();

  // Check if market name itself starts with a known hub (e.g. "Rayya APMC")
  for (const [key, coords] of Object.entries(DISTRICT_COORDS)) {
    if (cleanMarket.includes(key)) {
      const { latOffset, lngOffset } = marketJitter(market);
      return { lat: coords.lat + latOffset, lng: coords.lng + lngOffset, exact: true };
    }
  }

  if (cleanDistrict && DISTRICT_COORDS[cleanDistrict]) {
    const base = DISTRICT_COORDS[cleanDistrict];
    const { latOffset, lngOffset } = marketJitter(market);
    return { lat: base.lat + latOffset, lng: base.lng + lngOffset, exact: true };
  }

  const stateCenter = STATE_CENTERS[String(state || "").trim()] || { lat: 23.5, lng: 77.5 };
  const { latOffset, lngOffset } = marketJitter(`${district}-${market}`);
  return { lat: stateCenter.lat + latOffset * 4, lng: stateCenter.lng + lngOffset * 4, exact: false };
}

/**
 * Great-circle Haversine distance in kilometers between two coordinates.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

/**
 * Geocode a place query in India (first checking local DISTRICT_COORDS, then OpenStreetMap Nominatim).
 */
export async function geocodeLocationIndia(query) {
  const clean = String(query || "").trim();
  if (!clean) return null;

  const lower = clean.toLowerCase();
  for (const [key, coords] of Object.entries(DISTRICT_COORDS)) {
    if (lower === key || lower.startsWith(`${key},`) || lower.includes(key)) {
      return {
        lat: coords.lat,
        lng: coords.lng,
        label: `${key.replace(/\b\w/g, (c) => c.toUpperCase())}, ${coords.state}`,
        state: coords.state,
      };
    }
  }

  if (geocodeCache.has(lower)) {
    return geocodeCache.get(lower);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=1&q=${encodeURIComponent(
      clean
    )}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "KrishiMandiApp/1.0" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const rows = await res.json();
    const first = Array.isArray(rows) ? rows[0] : null;
    if (!first?.lat || !first?.lon) return null;

    const result = {
      lat: Number(first.lat),
      lng: Number(first.lon),
      label: String(first.display_name || clean).split(",").slice(0, 3).join(", "),
      state: "",
    };
    geocodeCache.set(lower, result);
    return result;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Format an OSRM maneuver into a readable turn-by-turn instruction.
 */
function formatStepInstruction(step) {
  const type = step?.maneuver?.type || "continue";
  const modifier = step?.maneuver?.modifier ? ` ${step.maneuver.modifier}` : "";
  const road = step?.name ? ` onto ${step.name}` : "";

  if (type === "depart") return `Head${modifier}${road || " toward your route"}`;
  if (type === "arrive") return "Arrive at the Mandi";
  if (type === "roundabout" || type === "rotary") return `Take roundabout${road}`;
  if (type === "turn") return `Turn${modifier}${road}`;
  return `${type.charAt(0).toUpperCase()}${type.slice(1)}${modifier}${road}`;
}

/**
 * Fetch real road route geometry + turn-by-turn directions from OSRM,
 * falling back cleanly to a straight-line estimate if OSRM times out.
 */
export async function fetchRoadRoute({ fromLat, fromLng, toLat, toLng }) {
  const fallbackDistanceKm = haversineKm(fromLat, fromLng, toLat, toLng);
  const fallbackDurationMin = Math.max(5, Math.round((fallbackDistanceKm / 42) * 60));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true`;
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) throw new Error("OSRM error");

    const json = await res.json();
    const route = json?.routes?.[0];
    if (!route?.geometry?.coordinates?.length) throw new Error("No route");

    const coordinates = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    const steps = (route.legs?.[0]?.steps || [])
      .slice(0, 30)
      .map((step) => ({
        instruction: formatStepInstruction(step),
        distanceKm: Number(((step.distance || 0) / 1000).toFixed(1)),
        durationMin: Math.max(1, Math.round((step.duration || 0) / 60)),
      }));

    return {
      source: "osrm",
      distanceKm: Number(((route.distance || 0) / 1000).toFixed(1)),
      durationMin: Math.max(1, Math.round((route.duration || 0) / 60)),
      coordinates,
      steps,
    };
  } catch {
    return {
      source: "estimate",
      distanceKm: fallbackDistanceKm,
      durationMin: fallbackDurationMin,
      coordinates: [
        [fromLat, fromLng],
        [toLat, toLng],
      ],
      steps: [
        {
          instruction: `Drive approximately ${fallbackDistanceKm} km toward the Mandi`,
          distanceKm: fallbackDistanceKm,
          durationMin: fallbackDurationMin,
        },
      ],
    };
  } finally {
    clearTimeout(timer);
  }
}
