import { NextResponse } from "next/server";

const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
const WEATHER_TIMEOUT_MS = 3500;
const weatherCache = new Map();

// Approximate coordinates for all 7 states and major districts
const STATE_COORDS = {
  Punjab: { lat: 30.9, lon: 75.85 },
  Haryana: { lat: 29.69, lon: 76.99 },
  "Uttar Pradesh": { lat: 26.85, lon: 80.95 },
  Rajasthan: { lat: 26.91, lon: 75.79 },
  "Madhya Pradesh": { lat: 22.72, lon: 75.86 },
  Maharashtra: { lat: 19.99, lon: 73.79 },
  Gujarat: { lat: 23.02, lon: 72.57 },
};

const DISTRICT_COORDS = {
  Ludhiana: { lat: 30.9, lon: 75.85 },
  Amritsar: { lat: 31.63, lon: 74.87 },
  Bathinda: { lat: 30.21, lon: 74.95 },
  Jalandhar: { lat: 31.33, lon: 75.58 },
  Patiala: { lat: 30.34, lon: 76.39 },
  Karnal: { lat: 29.69, lon: 76.99 },
  Hisar: { lat: 29.15, lon: 75.72 },
  Agra: { lat: 27.18, lon: 78.01 },
  Lucknow: { lat: 26.85, lon: 80.95 },
  Varanasi: { lat: 25.32, lon: 82.97 },
  Jaipur: { lat: 26.91, lon: 75.79 },
  Kota: { lat: 25.21, lon: 75.86 },
  Indore: { lat: 22.72, lon: 75.86 },
  Bhopal: { lat: 23.26, lon: 77.41 },
  Nashik: { lat: 19.99, lon: 73.79 },
  Lasalgaon: { lat: 20.14, lon: 74.24 },
  Pune: { lat: 18.52, lon: 73.86 },
  Nagpur: { lat: 21.15, lon: 79.09 },
  Ahmedabad: { lat: 23.02, lon: 72.57 },
  Rajkot: { lat: 22.3, lon: 70.8 },
  Surat: { lat: 21.17, lon: 72.83 },
};

function describeWmoCode(code) {
  if (code === 0) return "Clear Sky";
  if (code <= 3) return "Partly Cloudy";
  if (code === 45 || code === 48) return "Misty / Foggy";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "Light Rain";
  if (code >= 95) return "Thunderstorm";
  return "Fair Weather";
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const state = searchParams.get("state")?.trim() || "Punjab";
  const district = searchParams.get("district")?.trim() || "";

  const coords = DISTRICT_COORDS[district] || STATE_COORDS[state] || STATE_COORDS.Punjab;
  const cacheKey = `${coords.lat},${coords.lon}`;
  const cached = weatherCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < WEATHER_CACHE_TTL_MS) {
    return NextResponse.json(cached.body, { status: 200 });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&current=temperature_2m,relative_humidity_2m,weather_code`;
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) {
      return NextResponse.json({ available: false }, { status: 200 });
    }
    const json = await res.json();
    const cur = json?.current;
    if (!cur || typeof cur.temperature_2m !== "number") {
      return NextResponse.json({ available: false }, { status: 200 });
    }

    const body = {
      available: true,
      tempC: Math.round(cur.temperature_2m),
      humidity: Math.round(cur.relative_humidity_2m ?? 45),
      condition: describeWmoCode(Number(cur.weather_code ?? 0)),
    };
    weatherCache.set(cacheKey, { timestamp: Date.now(), body });
    return NextResponse.json(body, { status: 200 });
  } catch {
    return NextResponse.json({ available: false }, { status: 200 });
  } finally {
    clearTimeout(timer);
  }
}
