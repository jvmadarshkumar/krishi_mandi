import { NextResponse, after } from "next/server";
import { fetchFromGov, getPrices, loadSeed, matchesCrop, saveToDb } from "@/lib/prices";
import { connectDB } from "@/lib/db";
import PriceRecord from "@/models/PriceRecord";

const FEATURED_CROPS = ["Wheat", "Onion", "Soybean", "Tomato", "Rice", "Cotton", "Mustard", "Potato"];
const DEFAULT_OVERVIEW_STATES = ["Maharashtra", "Madhya Pradesh", "Punjab"];

function pctChange(current, previous) {
  if (!previous || previous <= 0) return 0;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function formatDelta(num) {
  const val = Number(num || 0);
  return `${val >= 0 ? "+" : ""}${val.toFixed(1)}%`;
}

function getLatestDate(records) {
  return records.reduce((max, rec) => (rec.date > max ? rec.date : max), "");
}

/**
 * Load recent cached records from MongoDB when live gov data is unavailable.
 */
async function loadOverviewFromDb(state) {
  try {
    await connectDB();
    const query = {};
    if (state) {
      const escaped = String(state).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.state = new RegExp(`^${escaped}$`, "i");
    }
    const docs = await PriceRecord.find(query).sort({ date: -1 }).limit(500).lean();
    const valid = docs
      .map((doc) => ({
        crop: doc.crop,
        state: doc.state,
        district: doc.district,
        market: doc.market,
        date: new Date(doc.date).toISOString().slice(0, 10),
        minPrice: doc.minPrice,
        maxPrice: doc.maxPrice,
        modalPrice: doc.modalPrice,
      }))
      .filter((r) => r.modalPrice >= 50 && r.minPrice >= 50 && r.maxPrice >= r.modalPrice);

    const latestDate = getLatestDate(valid);
    return latestDate ? valid.filter((r) => r.date === latestDate) : [];
  } catch {
    return [];
  }
}

/**
 * Scale bar heights gently around 90% of minPrice so small percentage moves stay proportional.
 */
function scaleBarHeight(price, floorPrice, ceilingPrice) {
  const span = Math.max(1, ceilingPrice - floorPrice);
  const ratio = (price - floorPrice) / span;
  return Math.max(28, Math.min(100, Math.round(28 + ratio * 72)));
}

/**
 * Build either a 7-day trend bar series or a today's top-mandis bar comparison when < 3 days exist.
 */
async function buildChartSeries({ chartCrop, chartState, searchedRecords, updatedDate }) {
  if (chartCrop && chartState) {
    const historyRes = await getPrices({
      crop: chartCrop,
      state: chartState,
      days: 7,
      preferDistrict: false,
    });

    const dailyMap = new Map();
    for (const rec of historyRes.data || []) {
      if (!dailyMap.has(rec.date)) dailyMap.set(rec.date, []);
      dailyMap.get(rec.date).push(rec.modalPrice);
    }

    const dailySeries = Array.from(dailyMap.keys())
      .sort()
      .slice(-7)
      .map((date) => {
        const vals = dailyMap.get(date);
        return {
          date,
          modalPrice: Math.round(vals.reduce((s, n) => s + n, 0) / vals.length),
        };
      });

    if (dailySeries.length >= 3) {
      const prices = dailySeries.map((d) => d.modalPrice);
      const minP = Math.min(...prices);
      const maxP = Math.max(...prices);
      const floor = Math.floor(minP * 0.88);
      return {
        mode: "trend",
        cropKey: chartCrop,
        state: chartState,
        bars: dailySeries.map((pt) => ({
          key: pt.date,
          date: pt.date,
          label: null,
          modalPrice: pt.modalPrice,
          heightPercent: scaleBarHeight(pt.modalPrice, floor, maxP),
          highlight: pt.date === updatedDate,
        })),
      };
    }
  }

  // Fallback for single-day live state data (MP, MH, Haryana, Gujarat) or specific searches:
  // plot top up to 7 live mandis for the spotlight crop so the chart always shows live market spread
  const cropFiltered = chartCrop
    ? searchedRecords.filter((rec) => matchesCrop(rec.crop, chartCrop))
    : [];
  const barPool = (cropFiltered.length >= 2 ? cropFiltered : searchedRecords)
    .slice()
    .sort((a, b) => b.modalPrice - a.modalPrice);

  const uniqueByMandi = [];
  const seenMandis = new Set();
  for (const rec of barPool) {
    const k = `${rec.market}__${rec.district}`;
    if (seenMandis.has(k)) continue;
    seenMandis.add(k);
    uniqueByMandi.push(rec);
    if (uniqueByMandi.length >= 7) break;
  }

  if (uniqueByMandi.length === 0) {
    return { mode: "empty", cropKey: chartCrop || "", state: chartState || "", bars: [] };
  }

  const prices = uniqueByMandi.map((r) => r.modalPrice);
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const floor = Math.floor(minP * 0.88);

  return {
    mode: "mandis",
    cropKey: chartCrop || uniqueByMandi[0].crop,
    state: chartState || uniqueByMandi[0].state,
    bars: uniqueByMandi.map((rec, idx) => ({
      key: `${rec.market}-${rec.district}`,
      date: null,
      label: rec.district || rec.market,
      subLabel: rec.market,
      modalPrice: rec.modalPrice,
      heightPercent: scaleBarHeight(rec.modalPrice, floor, maxP),
      highlight: idx === 0,
    })),
  };
}

/**
 * GET /api/prices/overview?state=&q=&crop=
 * Public endpoint backing the "Live Mandis" (/overview) page with real data.gov.in,
 * MongoDB cached, and seed-price records.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const state = searchParams.get("state")?.trim() || "";
  const query = searchParams.get("q")?.trim() || "";
  const cropFilter = searchParams.get("crop")?.trim() || "";
  const qLower = query.toLowerCase();

  try {
    let source = "live";
    let poolRecords = [];

    // 1. Try live government feed
    if (state) {
      poolRecords = await fetchFromGov({ state });
    } else {
      const batches = await Promise.all(
        DEFAULT_OVERVIEW_STATES.map((st) => fetchFromGov({ state: st }))
      );
      poolRecords = batches.flat();
    }

    if (poolRecords.length > 0) {
      const toPersist = poolRecords.slice(0, 600);
      try {
        after(() => saveToDb(toPersist).catch(() => {}));
      } catch {
        void saveToDb(toPersist).catch(() => {});
      }
    } else {
      // 2. Fallback to cached MongoDB records
      const dbRecords = await loadOverviewFromDb(state);
      if (dbRecords.length > 0) {
        poolRecords = dbRecords;
        source = "cached";
      } else {
        // 3. Fallback to latest date of seed JSON records
        const seedRecords = await loadSeed();
        const latestSeedDate = getLatestDate(seedRecords);
        poolRecords = seedRecords.filter(
          (r) =>
            r.date === latestSeedDate &&
            (!state || r.state.toLowerCase() === state.toLowerCase())
        );
        source = "sample";
      }
    }

    // Apply search query (`q`) and optional crop filter tab (`crop`)
    let searchedRecords = qLower
      ? poolRecords.filter(
          (rec) =>
            rec.crop.toLowerCase().includes(qLower) ||
            rec.market.toLowerCase().includes(qLower) ||
            rec.district.toLowerCase().includes(qLower) ||
            rec.state.toLowerCase().includes(qLower) ||
            FEATURED_CROPS.some(
              (fc) => fc.toLowerCase().includes(qLower) && matchesCrop(rec.crop, fc)
            )
        )
      : poolRecords;

    if (cropFilter && cropFilter.toLowerCase() !== "all") {
      searchedRecords = searchedRecords.filter((rec) => matchesCrop(rec.crop, cropFilter));
    }

    // Empty-search or empty-filter response: never fabricate unrelated fallback stats or mandis
    if (searchedRecords.length === 0) {
      return NextResponse.json(
        {
          found: false,
          source,
          state: state || "all",
          query,
          crop: cropFilter || "all",
          updatedDate: getLatestDate(poolRecords) || new Date().toISOString().slice(0, 10),
          totalRecords: 0,
          activeMandisCount: 0,
          stats: null,
          spotlight: null,
          strategies: [],
          cards: [],
          momentum: { mode: "empty", cropKey: cropFilter || "", state: state || "", bars: [] },
          mandis: [],
        },
        { status: 200 }
      );
    }

    // Compute per-crop average & delta across matching records
    const cards = [];
    const seenMarkets = new Set();

    const expandMultiMandiCards = Boolean(qLower || (cropFilter && cropFilter.toLowerCase() !== "all"));

    if (!expandMultiMandiCards) {
      // "All Crops" view: show the top-paying market for each featured crop (up to 8 cards)
      for (const cropKey of FEATURED_CROPS) {
        const matches = searchedRecords.filter((rec) => matchesCrop(rec.crop, cropKey));
        if (matches.length === 0) continue;

        const sorted = [...matches].sort((a, b) => b.modalPrice - a.modalPrice);
        const top = sorted[0];
        const avgModal = Math.round(sorted.reduce((s, r) => s + r.modalPrice, 0) / sorted.length);
        const deltaPct = avgModal > 0 ? pctChange(top.modalPrice, avgModal) : 0;

        cards.push({
          key: cropKey.toLowerCase(),
          cropKey,
          rawCrop: top.crop,
          market: top.market,
          district: top.district,
          state: top.state,
          date: top.date,
          price: top.modalPrice,
          minPrice: top.minPrice,
          maxPrice: top.maxPrice,
          delta: formatDelta(deltaPct),
          positive: deltaPct >= 0,
        });
      }
    }

    // If user searched (e.g. "Rice", "Ludhiana", "Garlic") OR clicked a crop tab,
    // display up to 8 distinct market cards so the grid populates cleanly
    if (expandMultiMandiCards || cards.length === 0) {
      const sortedAll = [...searchedRecords].sort((a, b) => b.modalPrice - a.modalPrice);
      const avgPool = Math.round(
        sortedAll.reduce((s, r) => s + r.modalPrice, 0) / sortedAll.length
      );

      for (const rec of sortedAll) {
        const uniq = `${rec.market}__${rec.crop}`;
        if (seenMarkets.has(uniq)) continue;
        seenMarkets.add(uniq);

        const matchedFeatured = FEATURED_CROPS.find((fc) => matchesCrop(rec.crop, fc));
        const cropKey = matchedFeatured || rec.crop;
        const deltaPct = avgPool > 0 ? pctChange(rec.modalPrice, avgPool) : 0;

        cards.push({
          key: uniq.toLowerCase(),
          cropKey,
          rawCrop: rec.crop,
          market: rec.market,
          district: rec.district,
          state: rec.state,
          date: rec.date,
          price: rec.modalPrice,
          minPrice: rec.minPrice,
          maxPrice: rec.maxPrice,
          delta: formatDelta(deltaPct),
          positive: deltaPct >= 0,
        });

        if (cards.length >= 8) break;
      }
    }

    // Aggregate open mandis strictly from `searchedRecords`
    const byMarket = new Map();
    for (const rec of searchedRecords) {
      const mKey = `${rec.market}__${rec.district}`;
      if (!byMarket.has(mKey)) {
        byMarket.set(mKey, {
          market: rec.market,
          district: rec.district,
          state: rec.state,
          date: rec.date,
          topCrop: rec.crop,
          topModalPrice: rec.modalPrice,
          lots: 0,
        });
      }
      const entry = byMarket.get(mKey);
      entry.lots += 1;
      if (rec.modalPrice > entry.topModalPrice) {
        entry.topModalPrice = rec.modalPrice;
        entry.topCrop = rec.crop;
      }
    }

    const mandis = Array.from(byMarket.values())
      .sort((a, b) => {
        if (b.lots !== a.lots) return b.lots - a.lots;
        return b.topModalPrice - a.topModalPrice;
      })
      .slice(0, 3);

    const updatedDate = getLatestDate(searchedRecords) || new Date().toISOString().slice(0, 10);

    // Choose dynamic chart crop & state based on active selection
    const spotlight = cards[0] || null;
    const chartCrop =
      cropFilter && cropFilter.toLowerCase() !== "all"
        ? cropFilter
        : spotlight?.cropKey || "Wheat";
    const chartState = state || spotlight?.state || "Punjab";

    const momentum = await buildChartSeries({
      chartCrop,
      chartState,
      searchedRecords,
      updatedDate,
    });

    // Dynamic Hero Stats strictly anchored to active results (never unrelated fallbacks)
    const wheatCard = cards.find((c) => c.cropKey === "Wheat");
    const primaryStatCard = wheatCard || spotlight;
    const secondaryStatCard =
      cards.find((c) => c.cropKey === "Onion" && !qLower && (!cropFilter || cropFilter === "all")) ||
      spotlight;

    return NextResponse.json(
      {
        found: true,
        source,
        state: state || "all",
        query,
        crop: cropFilter || "all",
        updatedDate,
        totalRecords: searchedRecords.length,
        activeMandisCount: byMarket.size,
        stats: {
          primaryPrice: primaryStatCard?.price ?? 0,
          primaryCrop: primaryStatCard?.cropKey || primaryStatCard?.rawCrop || "",
          secondaryDelta: secondaryStatCard?.delta || "+0.0%",
          secondaryPositive: secondaryStatCard ? secondaryStatCard.positive : true,
          secondaryCrop: secondaryStatCard?.cropKey || secondaryStatCard?.rawCrop || "",
          mandisShowing: byMarket.size,
        },
        spotlight,
        strategies: cards.slice(0, 2),
        cards: cards.slice(0, 8),
        momentum,
        mandis,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Overview prices route error:", error);
    return NextResponse.json(
      { error: "Unable to load live mandi overview right now." },
      { status: 500 }
    );
  }
}
