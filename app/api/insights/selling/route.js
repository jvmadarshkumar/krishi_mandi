import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getPrices } from "@/lib/prices";
import { bestSellingWindow, forecastPrices, getTrend } from "@/lib/forecast";
import { buildSellingFallbackExplanation, generateExplanation } from "@/lib/ai";
import {
  formatLocaleMonth,
  normalizeLang,
  tCrop,
  tState,
  translate,
  translateTrendLabel,
} from "@/lib/i18n";

const SELLING_CACHE_TTL_MS = 3 * 60 * 1000;
const SELLING_CACHE_MAX_ENTRIES = 200;
const sellingResponseCache = new Map();

function setBoundedSellingCache(key, value) {
  if (sellingResponseCache.size >= SELLING_CACHE_MAX_ENTRIES) {
    const oldestKey = sellingResponseCache.keys().next().value;
    if (oldestKey !== undefined) sellingResponseCache.delete(oldestKey);
  }
  sellingResponseCache.set(key, value);
}

function aggregateDailySeries(records) {
  const byDate = new Map();
  for (const rec of records) {
    if (!byDate.has(rec.date)) {
      byDate.set(rec.date, { min: [], max: [], modal: [] });
    }
    const b = byDate.get(rec.date);
    b.min.push(rec.minPrice);
    b.max.push(rec.maxPrice);
    b.modal.push(rec.modalPrice);
  }

  return Array.from(byDate.keys())
    .sort()
    .map((date) => {
      const b = byDate.get(date);
      return {
        date,
        modalPrice: Math.round(b.modal.reduce((s, n) => s + n, 0) / b.modal.length),
        minPrice: Math.min(...b.min),
        maxPrice: Math.max(...b.max),
      };
    });
}

function pctDiff(target, base) {
  if (!base || base <= 0) return 0;
  return Number((((target - base) / base) * 100).toFixed(1));
}

/**
 * POST /api/insights/selling
 * Body: { crop, state, district }
 * Protected route: analyzes 180-day history using moving averages, linear regression,
 * monthly seasonality, and Gemini AI (with rule-based fallback).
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

    const crop = typeof body?.crop === "string" ? body.crop.trim() : "";
    const state = typeof body?.state === "string" ? body.state.trim() : "";
    const district = typeof body?.district === "string" ? body.district.trim() : "";
    const lang = normalizeLang(body?.lang);
    const includeAi = body?.includeAi !== false;

    if (!crop || !state) {
      return NextResponse.json(
        { error: "Both 'crop' and 'state' are required." },
        { status: 400 }
      );
    }

    const cacheKey = `${crop.toLowerCase()}|${state.toLowerCase()}|${district.toLowerCase()}|${lang}|${includeAi}`;
    const cachedPayload = sellingResponseCache.get(cacheKey);
    if (cachedPayload && Date.now() - cachedPayload.timestamp < SELLING_CACHE_TTL_MS) {
      return NextResponse.json(cachedPayload.body, { status: 200 });
    }

    // 1. Load up to 180 days of historical prices
    const { data, source } = await getPrices({
      crop,
      state,
      district,
      days: 180,
      preferDistrict: true,
    });

    const series = aggregateDailySeries(data);

    if (series.length === 0) {
      return NextResponse.json(
        {
          found: false,
          source,
          crop,
          state,
          district,
          aiGenerated: false,
          disclaimer: translate(lang, "common.disclaimer"),
        },
        { status: 200 }
      );
    }

    // 2. Run plain-JS trend & forecasting analysis
    const currentModalPrice = series[series.length - 1].modalPrice;
    const trend = getTrend(series);
    const forecast = forecastPrices(series, 30);
    const windowSummary = bestSellingWindow(series);

    const expectedChange7d = pctDiff(forecast.day7Price, currentModalPrice);
    const expectedChange30d = pctDiff(forecast.day30Price, currentModalPrice);

    // 3. Build 3 structured localized "Why this advice?" cards from real numbers
    const localizedCrop = tCrop(crop, lang);
    const localizedState = tState(state, lang);
    const place = district ? `${district}, ${localizedState}` : localizedState;
    const localizedBestMonths =
      windowSummary.bestMonths.map((m) => formatLocaleMonth(m, lang, "long")).join(" & ") ||
      translate(lang, "insights.why2RecentMonths");
    const targetHoldMonth = windowSummary.recommendation.startsWith("Hold until ")
      ? formatLocaleMonth(windowSummary.recommendation.slice("Hold until ".length), lang, "long")
      : translate(lang, "insights.why2RecentMonths");

    const whyReasons = [
      {
        title: translate(lang, "insights.why1Title"),
        desc: translate(lang, "insights.why1Desc", {
          crop: localizedCrop,
          trend: translateTrendLabel(trend, lang),
          day7Price: forecast.day7Price.toLocaleString("en-IN"),
          change7d: `${expectedChange7d >= 0 ? "+" : ""}${expectedChange7d}%`,
          day30Price: forecast.day30Price.toLocaleString("en-IN"),
        }),
      },
      {
        title: translate(lang, "insights.why2Title"),
        desc: translate(lang, "insights.why2Desc", {
          monthCount: windowSummary.monthlyAverages.length,
          rank: windowSummary.currentMonthRank,
          bestMonths: localizedBestMonths,
        }),
      },
      {
        title: translate(lang, "insights.why3Title"),
        desc:
          windowSummary.recommendation === "Sell now"
            ? translate(lang, "insights.why3DescSell", {
                place,
                price: currentModalPrice.toLocaleString("en-IN"),
              })
            : translate(lang, "insights.why3DescHold", {
                targetMonth: targetHoldMonth,
              }),
      },
    ];

    // 4. Ask Gemini for a short plain-language summary (skipped when includeAi: false, e.g. /planner)
    let aiText = null;
    if (includeAi) {
      const prompt = `A farmer in ${district || state}, ${state} is checking when to sell ${crop}. Current modal price is ₹${currentModalPrice.toLocaleString(
        "en-IN"
      )}/qtl. Recent trend is ${trend}. Best historical months are ${
        windowSummary.bestMonths.join(" and ") || "this month"
      } (current month rank ${windowSummary.currentMonthRank} of ${
        windowSummary.monthlyAverages.length
      }). Forecasted 7-day price is ₹${forecast.day7Price.toLocaleString(
        "en-IN"
      )}/qtl and 30-day price is ₹${forecast.day30Price.toLocaleString(
        "en-IN"
      )}/qtl. Our recommendation is "${windowSummary.recommendation}". Write a practical, friendly selling advice summary.`;

      aiText = await generateExplanation(prompt, lang);
    }

    const explanation =
      aiText ||
      buildSellingFallbackExplanation({
        crop,
        district,
        state,
        recommendation: windowSummary.recommendation,
        trend,
        bestMonths: windowSummary.bestMonths,
        currentModalPrice,
        lang,
      });

    const responseBody = {
      found: true,
      source,
      crop,
      state,
      district,
      currentModalPrice,
      recommendation: windowSummary.recommendation,
      bestMonths: windowSummary.bestMonths,
      currentMonthRank: windowSummary.currentMonthRank,
      trend,
      forecast: {
        day7Price: forecast.day7Price,
        day30Price: forecast.day30Price,
        expectedChange7d,
        expectedChange30d,
        next7: forecast.next7,
        next30: forecast.next30,
      },
      monthlyAverages: windowSummary.monthlyAverages,
      explanation,
      whyReasons,
      aiGenerated: Boolean(aiText),
      disclaimer: translate(lang, "common.disclaimer"),
    };
    setBoundedSellingCache(cacheKey, { timestamp: Date.now(), body: responseBody });

    return NextResponse.json(responseBody, { status: 200 });
  } catch (error) {
    console.error("Selling insights route error:", error);
    return NextResponse.json(
      { error: "Unable to generate selling insights right now." },
      { status: 500 }
    );
  }
}
