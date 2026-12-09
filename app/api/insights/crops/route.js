import { NextResponse } from "next/server";
import cropsCatalog from "@/data/crops.json";
import { getAuthenticatedUser } from "@/lib/auth";
import { getPrices } from "@/lib/prices";
import { getTrend } from "@/lib/forecast";
import { generateBatchCropReasons } from "@/lib/ai";
import { normalizeLang, tSeason, tSoil, translate } from "@/lib/i18n";

const CROPS_CACHE_TTL_MS = 3 * 60 * 1000;
const CROPS_CACHE_MAX_ENTRIES = 200;
const cropsResponseCache = new Map();

function setBoundedCropsCache(key, value) {
  if (cropsResponseCache.size >= CROPS_CACHE_MAX_ENTRIES) {
    const oldestKey = cropsResponseCache.keys().next().value;
    if (oldestKey !== undefined) cropsResponseCache.delete(oldestKey);
  }
  cropsResponseCache.set(key, value);
}

function aggregateDailySeries(records) {
  const byDate = new Map();
  for (const rec of records) {
    if (!byDate.has(rec.date)) byDate.set(rec.date, []);
    byDate.get(rec.date).push(rec.modalPrice);
  }

  return Array.from(byDate.keys())
    .sort()
    .map((date) => {
      const prices = byDate.get(date);
      const avgModal = Math.round(prices.reduce((s, n) => s + n, 0) / prices.length);
      return { date, modalPrice: avgModal };
    });
}

function matchesSoil(suitableSoils, soilType) {
  const cleanSoil = String(soilType || "").trim().toLowerCase();
  const normalizedSoil = cleanSoil === "loamy" ? "alluvial" : cleanSoil;
  return suitableSoils.some((s) => s.toLowerCase() === normalizedSoil);
}

function matchesSeason(seasons, season) {
  const cleanSeason = String(season || "").trim().toLowerCase();
  return seasons.some((s) => s.toLowerCase() === cleanSeason);
}

/**
 * POST /api/insights/crops
 * Body: { state, district, soilType, season, landAcres }
 * Protected route: ranks top 3 crops by suitability score & estimated profitability,
 * enriched with Gemini plain-language reasons (or rule-based fallback).
 */
export async function POST(request) {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const state = typeof body?.state === "string" ? body.state.trim() : "";
    const district = typeof body?.district === "string" ? body.district.trim() : "";
    const soilType = typeof body?.soilType === "string" ? body.soilType.trim() : "";
    const season = typeof body?.season === "string" ? body.season.trim() : "";
    const landAcres = Number(body?.landAcres);
    const lang = normalizeLang(body?.lang);

    if (!state || !soilType || !season || !Number.isFinite(landAcres) || landAcres < 0.1) {
      return NextResponse.json(
        { error: "state, soilType, season, and landAcres (>= 0.1) are required." },
        { status: 400 }
      );
    }

    const cacheKey = `${state.toLowerCase()}|${district.toLowerCase()}|${soilType.toLowerCase()}|${season.toLowerCase()}|${landAcres}|${lang}`;
    const cachedPayload = cropsResponseCache.get(cacheKey);
    if (cachedPayload && Date.now() - cachedPayload.timestamp < CROPS_CACHE_TTL_MS) {
      return NextResponse.json(cachedPayload.body, { status: 200 });
    }

    // 1. Filter crops.json by soilType and season
    let isClosestMatch = false;
    let note = "";

    let candidates = cropsCatalog.filter(
      (item) => matchesSoil(item.suitableSoils, soilType) && matchesSeason(item.seasons, season)
    );

    // If no exact match exists, pick closest matches (season first, then soil)
    if (candidates.length === 0) {
      isClosestMatch = true;
      note = translate(lang, "insights.closestMatchNote", {
        soil: tSoil(soilType, lang),
        season: tSeason(season, lang),
      });

      const seasonOnly = cropsCatalog.filter((item) => matchesSeason(item.seasons, season));
      const soilOnly = cropsCatalog.filter((item) => matchesSoil(item.suitableSoils, soilType));
      candidates = seasonOnly.length > 0 ? seasonOnly : soilOnly.length > 0 ? soilOnly : cropsCatalog;
    }

    // Evaluate all matching candidates before ranking so high-profit crops are never skipped
    const evaluated = await Promise.all(
      candidates.map(async (item) => {
        const { data, source } = await getPrices({
          crop: item.crop,
          state,
          district,
          days: 30,
          preferDistrict: true,
        });

        const series = aggregateDailySeries(data);
        const hasMandiPrice = series.length > 0;
        const modalPrice = hasMandiPrice
          ? series[series.length - 1].modalPrice
          : item.fallbackPricePerQuintal;
        const trend = hasMandiPrice ? getTrend(series) : "stable";

        const profitPerAcre = Math.round(item.yieldPerAcre * modalPrice - item.costPerAcre);
        const totalProfit = Math.round(profitPerAcre * landAcres);

        return {
          ...item,
          modalPrice,
          priceSource: hasMandiPrice ? source : "reference",
          trend,
          profitPerAcre,
          totalProfit,
          soilMatched: matchesSoil(item.suitableSoils, soilType),
          seasonMatched: matchesSeason(item.seasons, season),
        };
      })
    );

    // 3. Score each candidate (0-100): soil + season + profitability + price trend
    const maxProfit = Math.max(...evaluated.map((e) => e.profitPerAcre), 1);
    const minProfit = Math.min(...evaluated.map((e) => e.profitPerAcre), 0);
    const profitSpan = Math.max(1, maxProfit - minProfit);

    const scored = evaluated.map((item) => {
      const soilPts = item.soilMatched ? 35 : 15;
      const seasonPts = item.seasonMatched ? 30 : 12;
      const profitPts = Math.round(((item.profitPerAcre - minProfit) / profitSpan) * 25);
      const trendPts = item.trend === "rising" ? 10 : item.trend === "stable" ? 6 : 2;
      const suitabilityScore = Math.min(98, Math.max(35, soilPts + seasonPts + profitPts + trendPts));

      return {
        ...item,
        suitabilityScore,
      };
    });

    // 4. Sort by suitabilityScore descending (tie-break on profitPerAcre) and take top 3
    scored.sort((a, b) => {
      if (b.suitabilityScore !== a.suitabilityScore) {
        return b.suitabilityScore - a.suitabilityScore;
      }
      return b.profitPerAcre - a.profitPerAcre;
    });

    const top3 = scored.slice(0, 3);

    // 5. Generate short AI reasons for all 3 crops in a single batched Gemini call
    const { reasons, aiGenerated: anyAi } = await generateBatchCropReasons(
      top3,
      { state, district, soilType, season, landAcres },
      lang
    );

    const enrichedTop3 = top3.map((item, idx) => ({
      crop: item.crop,
      emoji: item.emoji,
      durationDays: item.durationDays,
      yieldPerAcre: item.yieldPerAcre,
      costPerAcre: item.costPerAcre,
      modalPrice: item.modalPrice,
      priceSource: item.priceSource,
      trend: item.trend,
      profitPerAcre: item.profitPerAcre,
      totalProfit: item.totalProfit,
      suitabilityScore: item.suitabilityScore,
      tip: item.tip,
      reason: reasons[idx],
    }));

    const responseBody = {
      crops: enrichedTop3,
      aiGenerated: anyAi,
      isClosestMatch,
      note,
      disclaimer: translate(lang, "common.disclaimer"),
    };
    setBoundedCropsCache(cacheKey, { timestamp: Date.now(), body: responseBody });

    return NextResponse.json(responseBody, { status: 200 });
  } catch (error) {
    console.error("Crop insights route error:", error);
    return NextResponse.json(
      { error: "Unable to generate crop recommendations right now." },
      { status: 500 }
    );
  }
}
