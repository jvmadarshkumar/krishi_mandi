import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getPrices } from "@/lib/prices";

function avg(nums) {
  if (!nums.length) return 0;
  return Math.round(nums.reduce((sum, n) => sum + n, 0) / nums.length);
}

function pctChange(current, previous) {
  if (!previous || previous <= 0) return 0;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

/**
 * GET /api/prices/current?crop&state&district
 * Protected route: returns latest min/max/modal prices, % change vs previous day, and source.
 */
export async function GET(request) {
  // 1. Verify logged-in user before catching build-time Next.js cookie signals
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const crop = searchParams.get("crop")?.trim() || "";
    const state = searchParams.get("state")?.trim() || "";
    const district = searchParams.get("district")?.trim() || "";

    // 2. Validate required query parameters
    if (!crop || !state) {
      return NextResponse.json(
        { error: "Both 'crop' and 'state' query parameters are required." },
        { status: 400 }
      );
    }

    // 3. Fetch live, cached, or sample price records (14-day window gives latest + prior day in one call)
    const { data, source } = await getPrices({
      crop,
      state,
      district,
      days: 14,
      preferDistrict: true,
    });

    if (!data || data.length === 0) {
      return NextResponse.json(
        {
          found: false,
          source,
          crop,
          state,
          district,
          minPrice: null,
          maxPrice: null,
          modalPrice: null,
          changePercent: null,
        },
        { status: 200 }
      );
    }

    // 4. Group records by ISO date to find the latest day
    const byDate = new Map();
    for (const rec of data) {
      if (!byDate.has(rec.date)) byDate.set(rec.date, []);
      byDate.get(rec.date).push(rec);
    }

    const sortedDates = Array.from(byDate.keys()).sort();
    const latestDate = sortedDates[sortedDates.length - 1];
    const latestRecords = byDate.get(latestDate);

    const minPrice = Math.min(...latestRecords.map((r) => r.minPrice));
    const maxPrice = Math.max(...latestRecords.map((r) => r.maxPrice));
    const modalPrice = avg(latestRecords.map((r) => r.modalPrice));

    // Compare against the previous available day (using 14d history if live feed returned 1 date)
    let changePercent = 0;
    let minChangePercent = 0;
    let maxChangePercent = 0;

    let compareRecords = null;
    if (sortedDates.length >= 2) {
      const prevDate = sortedDates[sortedDates.length - 2];
      compareRecords = byDate.get(prevDate);
    }

    if (compareRecords && compareRecords.length > 0) {
      const prevModal = avg(compareRecords.map((r) => r.modalPrice));
      const prevMin = Math.min(...compareRecords.map((r) => r.minPrice));
      const prevMax = Math.max(...compareRecords.map((r) => r.maxPrice));

      changePercent = pctChange(modalPrice, prevModal);
      minChangePercent = pctChange(minPrice, prevMin);
      maxChangePercent = pctChange(maxPrice, prevMax);
    }

    const usedStateFallback = Boolean(
      district &&
        !latestRecords.some(
          (r) => String(r.district || "").trim().toLowerCase() === district.toLowerCase()
        )
    );

    return NextResponse.json(
      {
        found: true,
        source,
        crop,
        state,
        district: latestRecords[0]?.district || district,
        requestedDistrict: district,
        usedStateFallback,
        date: latestDate,
        minPrice,
        maxPrice,
        modalPrice,
        changePercent,
        minChangePercent,
        maxChangePercent,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Current price route error:", error);
    return NextResponse.json(
      { error: "Unable to load current mandi prices right now." },
      { status: 500 }
    );
  }
}
