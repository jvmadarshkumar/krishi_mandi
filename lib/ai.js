/**
 * Google Gemini REST API helper (plain fetch, no SDK) with 10-second timeout
 * and safe rule-based fallbacks so routes never crash if AI is unavailable.
 */

import {
  formatLocaleMonth,
  normalizeLang,
  tCrop,
  tSeason,
  tSoil,
  tState,
  translate,
  translateRecommendation,
} from "@/lib/i18n";

const GEMINI_TIMEOUT_MS = 5000;
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const AI_CACHE_TTL_MS = 15 * 60 * 1000; // Reuse AI summaries for identical farm queries (15 min)
const AI_CACHE_MAX_ENTRIES = 200;

const aiResponseCache = new Map();
const inFlightAiRequests = new Map();

function setBoundedAiCache(key, value) {
  if (aiResponseCache.size >= AI_CACHE_MAX_ENTRIES) {
    const oldestKey = aiResponseCache.keys().next().value;
    if (oldestKey !== undefined) aiResponseCache.delete(oldestKey);
  }
  aiResponseCache.set(key, value);
}

const SYSTEM_INSTRUCTIONS = {
  en: "Respond in clear, friendly English for an Indian farmer, no markdown, 70 to 100 words across 2-3 complete sentences, no guarantees about prices.",
  hi: "Respond strictly in Hindi using pure Devanagari script only (no English words). Keep it clear, friendly, and practical for an Indian farmer, no markdown, 70 to 100 words across 2-3 complete sentences, no guarantees about prices. Use Indian Rupees with Latin digits like ₹2,480.",
  pa: "Respond strictly in Punjabi using pure Gurmukhi script only (no Latin or Devanagari letters). Keep it clear, friendly, and practical for an Indian farmer, no markdown, 70 to 100 words across 2-3 complete sentences, no guarantees about prices. Use Indian Rupees with Latin digits like ₹2,480.",
};

const BATCH_SYSTEM_INSTRUCTIONS = {
  en: "Respond in clear, friendly English for an Indian farmer, no markdown, no guarantees about prices.",
  hi: "Respond strictly in Hindi using pure Devanagari script only (no English words), no markdown, no guarantees about prices. Use Indian Rupees with Latin digits like ₹2,480.",
  pa: "Respond strictly in Punjabi using pure Gurmukhi script only (no Latin or Devanagari letters), no markdown, no guarantees about prices. Use Indian Rupees with Latin digits like ₹2,480.",
};

/**
 * Strip stray markdown characters and enforce clean single-paragraph plain text.
 */
function sanitizePlainText(text) {
  if (!text) return null;
  const cleaned = String(text)
    .replace(/[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || null;
}

/**
 * Call the Gemini REST API with caching & request coalescing.
 * Returns plain text in the requested language on success, or null if unavailable.
 */
export async function generateExplanation(
  prompt,
  lang = "en",
  { maxOutputTokens = 1200, systemInstruction: customInstruction = null } = {}
) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your-gemini-api-key") {
    return null;
  }

  const safeLang = normalizeLang(lang);
  const systemInstruction =
    customInstruction || SYSTEM_INSTRUCTIONS[safeLang] || SYSTEM_INSTRUCTIONS.en;
  const cacheKey = `${safeLang}::${maxOutputTokens}::${systemInstruction}::${prompt}`;
  const cached = aiResponseCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < AI_CACHE_TTL_MS) {
    return cached.text;
  }

  if (inFlightAiRequests.has(cacheKey)) {
    return inFlightAiRequests.get(cacheKey);
  }

  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig = {
    temperature: 0.4,
    maxOutputTokens,
  };
  if (model.startsWith("gemini-2.5")) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const requestPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: `${systemInstruction}\n\n${prompt}` }],
            },
          ],
          generationConfig,
        }),
      });

      if (!response.ok) {
        return null;
      }

      const json = await response.json();
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      const cleaned = sanitizePlainText(rawText);
      if (cleaned) {
        setBoundedAiCache(cacheKey, { timestamp: Date.now(), text: cleaned });
      }
      return cleaned;
    } catch {
      // Timeouts, network errors, or invalid JSON gracefully fall back to rule-based text
      return null;
    } finally {
      clearTimeout(timer);
      inFlightAiRequests.delete(cacheKey);
    }
  })();

  inFlightAiRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

/**
 * Generate short plain-language reasons for up to 3 crops in a single Gemini call
 * (avoids hitting free-tier concurrent rate limits and cuts AI round-trips by 3x).
 */
export async function generateBatchCropReasons(
  cropsList,
  { state, district, soilType, season, landAcres },
  lang = "en"
) {
  if (!Array.isArray(cropsList) || cropsList.length === 0) {
    return { reasons: [], aiGenerated: false };
  }

  const cropLines = cropsList
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.crop}: ₹${Number(item.modalPrice || 0).toLocaleString(
          "en-IN"
        )}/qtl, trend ${item.trend}, profit ₹${Number(item.profitPerAcre || 0).toLocaleString(
          "en-IN"
        )}/acre, tip: ${item.tip}`
    )
    .join(" ");

  const prompt = `Give exactly ${cropsList.length} short numbered lines (format "1) ...", "2) ...", "3) ...") explaining why each crop suits a farmer in ${
    district || state
  }, ${state} (${soilType} soil, ${season} season, ${landAcres} acres). Keep each line under 28 words: ${cropLines}`;

  const safeLang = normalizeLang(lang);
  const rawBatch = await generateExplanation(prompt, safeLang, {
    maxOutputTokens: 1500,
    systemInstruction: BATCH_SYSTEM_INSTRUCTIONS[safeLang] || BATCH_SYSTEM_INSTRUCTIONS.en,
  });
  const parsed = new Map();

  if (rawBatch) {
    const digitToIndex = {
      1: 0, 2: 1, 3: 2,
      "१": 0, "२": 1, "३": 2,
      "੧": 0, "੨": 1, "੩": 2,
    };
    const regex =
      /(?:^|\s)([1-3१-३੧-੩])[).:\-]\s*([\s\S]*?)(?=(?:\s+[1-3१-३੧-੩][).:\-]\s)|$)/g;
    let match;
    while ((match = regex.exec(rawBatch)) !== null) {
      const idx = digitToIndex[match[1]];
      const txt = sanitizePlainText(match[2]);
      if (idx !== undefined && idx >= 0 && idx < cropsList.length && txt) {
        parsed.set(idx, txt);
      }
    }
  }

  let aiGenerated = false;
  const reasons = cropsList.map((item, idx) => {
    const aiLine = parsed.get(idx);
    if (aiLine) {
      aiGenerated = true;
      return aiLine;
    }
    return buildCropFallbackReason({
      crop: item.crop,
      soilType,
      season,
      modalPrice: item.modalPrice,
      lang,
    });
  });

  return { reasons, aiGenerated };
}

/**
 * Deterministic localized rule-based reason for a crop suggestion card.
 */
export function buildCropFallbackReason({ crop, soilType, season, modalPrice, lang = "en" }) {
  const safeLang = normalizeLang(lang);
  const formattedPrice = Number(modalPrice || 0).toLocaleString("en-IN");

  return translate(safeLang, "insights.cropFallbackReason", {
    crop: tCrop(crop, safeLang),
    soil: tSoil(soilType, safeLang),
    season: tSeason(season, safeLang),
    price: formattedPrice,
  });
}

/**
 * Deterministic localized rule-based summary for the selling-window hero card.
 */
export function buildSellingFallbackExplanation({
  crop,
  district,
  state,
  recommendation,
  trend,
  bestMonths = [],
  currentModalPrice,
  lang = "en",
}) {
  const safeLang = normalizeLang(lang);
  const localizedCrop = tCrop(crop, safeLang);
  const localizedState = tState(state, safeLang);
  const place = district ? `${district}, ${localizedState}` : localizedState;
  const formattedPrice = Number(currentModalPrice || 0).toLocaleString("en-IN");
  const localizedRecommendation = translateRecommendation(recommendation, safeLang);

  const topMonthLocalized = bestMonths[0]
    ? formatLocaleMonth(bestMonths[0], safeLang, "long")
    : "";
  const topMonthText = topMonthLocalized
    ? translate(safeLang, "insights.sellingFallbackTopMonth", { month: topMonthLocalized })
    : "";

  const templateKey =
    trend === "rising"
      ? "insights.sellingFallbackRising"
      : trend === "falling"
        ? "insights.sellingFallbackFalling"
        : "insights.sellingFallbackStable";

  return translate(safeLang, templateKey, {
    crop: localizedCrop,
    place,
    price: formattedPrice,
    recommendation: localizedRecommendation,
    topMonthText,
  });
}
