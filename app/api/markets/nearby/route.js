import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getPrices } from "@/lib/prices";
import { DISTRICT_COORDS, haversineKm, resolveMandiCoordinates } from "@/lib/mandi-geo";

/**
 * GET /api/markets/nearby?crop&state&district
 * Protected route: returns markets in the same district first, then the rest
 * of the state, sorted by best modal price, with `bestPrice: true` on the top rate.
 */
export async function GET(request) {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const crop = searchParams.get("crop")?.trim() || "";
    const state = searchParams.get("state")?.trim() || "";
    const district = searchParams.get("district")?.trim() || "";

    if (!crop || !state) {
      return NextResponse.json(
        { error: "Both 'crop' and 'state' query parameters are required." },
        { status: 400 }
      );
    }

    // Load recent state-level records so we can list same-district + other-district markets
    const { data, source } = await getPrices({
      crop,
      state,
      district,
      days: 30,
      preferDistrict: false,
    });

    if (!data || data.length === 0) {
      return NextResponse.json(
        { found: false, source, crop, state, district, markets: [] },
        { status: 200 }
      );
    }

    // Keep the most recent date per market + district
    const latestByMarket = new Map();
    for (const rec of data) {
      const mKey = `${String(rec.market || "").toLowerCase()}__${String(rec.district || "").toLowerCase()}`;
      const existing = latestByMarket.get(mKey);
      if (!existing || rec.date > existing.date) {
        latestByMarket.set(mKey, rec);
      }
    }

    const districtLower = district.toLowerCase();
    const originCoords =
      (districtLower && DISTRICT_COORDS[districtLower]) ||
      resolveMandiCoordinates({ district, state });

    const list = Array.from(latestByMarket.values()).map((rec) => {
      const coords = resolveMandiCoordinates({
        market: rec.market,
        district: rec.district,
        state: rec.state,
      });
      const distanceKm = haversineKm(originCoords.lat, originCoords.lng, coords.lat, coords.lng);
      return {
        market: rec.market,
        district: rec.district,
        state: rec.state,
        date: rec.date,
        minPrice: rec.minPrice,
        maxPrice: rec.maxPrice,
        modalPrice: rec.modalPrice,
        lat: coords.lat,
        lng: coords.lng,
        distanceKm,
        sameDistrict: Boolean(districtLower && rec.district.toLowerCase() === districtLower),
        bestPrice: false,
      };
    });

    // Sort: same district first, then highest modalPrice descending
    list.sort((a, b) => {
      if (a.sameDistrict !== b.sameDistrict) {
        return a.sameDistrict ? -1 : 1;
      }
      return b.modalPrice - a.modalPrice;
    });

    // Mark the highest modalPrice market overall with `bestPrice: true`
    let topMarketIndex = 0;
    for (let i = 1; i < list.length; i += 1) {
      if (list[i].modalPrice > list[topMarketIndex].modalPrice) {
        topMarketIndex = i;
      }
    }
    if (list[topMarketIndex]) {
      list[topMarketIndex].bestPrice = true;
    }

    return NextResponse.json(
      {
        found: true,
        source,
        crop,
        state,
        district,
        markets: list,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Nearby markets route error:", error);
    return NextResponse.json(
      { error: "Unable to load nearby markets right now." },
      { status: 500 }
    );
  }
}
