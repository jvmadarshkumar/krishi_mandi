import { NextResponse } from "next/server";
import { getPrices, loadSeed, matchesCrop } from "@/lib/prices";
import {
  DISTRICT_COORDS,
  geocodeLocationIndia,
  haversineKm,
  resolveMandiCoordinates,
} from "@/lib/mandi-geo";

/**
 * GET /api/mandis/nearest?lat=&lng=&query=&crop=&state=
 * Public route: resolves user's GPS or searched place in India, ranks nearby mandis
 * by Haversine distance, and enriches each with latest crop/mandi rate + coordinates.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  try {
    const latParam = searchParams.get("lat");
    const lngParam = searchParams.get("lng");
    const query = searchParams.get("query")?.trim() || "";
    const crop = searchParams.get("crop")?.trim() || "";
    const stateFilter = searchParams.get("state")?.trim() || "";

    let origin = null;
    const parsedLat = latParam !== null && latParam !== "" ? Number(latParam) : NaN;
    const parsedLng = lngParam !== null && lngParam !== "" ? Number(lngParam) : NaN;

    if (
      Number.isFinite(parsedLat) &&
      Number.isFinite(parsedLng) &&
      parsedLat >= -90 &&
      parsedLat <= 90 &&
      parsedLng >= -180 &&
      parsedLng <= 180
    ) {
      origin = {
        lat: parsedLat,
        lng: parsedLng,
        label: query || "Your GPS Location",
        state: stateFilter || "",
      };
    } else if (query) {
      origin = await geocodeLocationIndia(query);
      if (!origin) {
        return NextResponse.json(
          { error: "Could not find that location in India. Try a district or city name." },
          { status: 404 }
        );
      }
    } else {
      const fallback = DISTRICT_COORDS.ludhiana;
      origin = {
        lat: fallback.lat,
        lng: fallback.lng,
        label: "Ludhiana, Punjab",
        state: "Punjab",
      };
    }

    // Fetch live/DB/seed prices (both origin-state scoped if known and nationwide seed fallback)
    const targetState = stateFilter || origin.state || "";
    let records = [];
    let source = "sample";

    if (crop) {
      const primary = await getPrices({
        crop,
        state: targetState,
        days: 30,
        preferDistrict: false,
      });
      records = primary.data || [];
      source = primary.source || "sample";
    }

    // Merge seed records across India so nearby mandis in neighboring states/districts are always included
    const seedRecords = await loadSeed();
    const filteredSeed = crop
      ? seedRecords.filter((rec) => matchesCrop(rec.crop, crop))
      : seedRecords;

    const combined = [...records, ...filteredSeed];
    const byMarket = new Map();

    for (const rec of combined) {
      if (stateFilter && rec.state.toLowerCase() !== stateFilter.toLowerCase()) continue;
      const key = `${String(rec.market || "").toLowerCase()}__${String(
        rec.district || ""
      ).toLowerCase()}__${String(rec.state || "").toLowerCase()}`;
      const existing = byMarket.get(key);
      if (!existing || rec.date > existing.date) {
        byMarket.set(key, rec);
      }
    }

    const mandis = Array.from(byMarket.values())
      .map((rec) => {
        const coords = resolveMandiCoordinates({
          market: rec.market,
          district: rec.district,
          state: rec.state,
        });
        const distanceKm = haversineKm(origin.lat, origin.lng, coords.lat, coords.lng);
        return {
          market: rec.market,
          district: rec.district,
          state: rec.state,
          crop: rec.crop,
          date: rec.date,
          minPrice: rec.minPrice,
          maxPrice: rec.maxPrice,
          modalPrice: rec.modalPrice,
          lat: coords.lat,
          lng: coords.lng,
          distanceKm,
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 20);

    return NextResponse.json(
      {
        found: mandis.length > 0,
        source,
        origin,
        crop: crop || "All Crops",
        mandis,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Nearest mandis API error:", error);
    return NextResponse.json(
      { error: "Unable to search nearby mandis right now." },
      { status: 500 }
    );
  }
}
