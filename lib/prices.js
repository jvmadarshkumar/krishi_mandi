import { readFile } from "node:fs/promises";
import path from "node:path";
import { after } from "next/server";
import { connectDB } from "@/lib/db";
import PriceRecord from "@/models/PriceRecord";

const DATA_GOV_ENDPOINT =
  "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070";
const FETCH_TIMEOUT_MS = 4500;
const GOV_CACHE_TTL_MS = 5 * 60 * 1000; // Cache successful gov API lookups for 5 minutes
const GOV_FAILURE_COOLDOWN_MS = 60 * 1000; // Pause retries briefly when data.gov.in refuses/times out
const DB_CACHE_TTL_MS = 2 * 60 * 1000; // Reuse recent MongoDB history queries for 2 minutes
const MIN_VALID_PRICE_PER_QTL = 50; // Filter out corrupted zero / paise test rows in AGMARKNET

let cachedSeedRecords = null;
let lastGlobalGovFailureAt = 0;
const stateResponseCache = new Map();
const failedStateTimestamps = new Map();
const inFlightStateFetches = new Map();
const savedStateTimestamps = new Map();
const dbHistoryCache = new Map();
const inFlightDbQueries = new Map();

const CROP_MATCHERS = {
  wheat: { include: ["wheat"], exclude: ["broken wheat", "flour", "atta"] },
  rice: { include: ["rice", "paddy", "basmati"], exclude: ["broken rice", "rice bran", "husk"] },
  cotton: { include: ["cotton", "kapas", "narma"], exclude: ["cotton seed", "seed", "oil", "cake"] },
  mustard: { include: ["mustard", "rapeseed", "sarson", "toria", "rai"], exclude: ["oil", "cake"] },
  maize: { include: ["maize"], exclude: [] },
  sugarcane: { include: ["sugarcane"], exclude: [] },
  potato: { include: ["potato"], exclude: ["sweet potato"] },
  onion: { include: ["onion"], exclude: [] },
  tomato: { include: ["tomato"], exclude: [] },
  soybean: { include: ["soybean", "soyabean", "soya"], exclude: ["oil", "cake"] },
  groundnut: { include: ["groundnut", "peanut"], exclude: ["oil", "cake"] },
  chickpea: {
    include: ["chickpea", "bengal gram", "chana", "kabuli chana"],
    exclude: ["green gram", "black gram", "red gram", "horse gram", "split"],
  },
  bajra: { include: ["bajra", "pearl millet", "cumbu"], exclude: [] },
  barley: { include: ["barley", "jau"], exclude: [] },
  sunflower: { include: ["sunflower"], exclude: ["oil", "cake"] },
};

/**
 * Convert DD/MM/YYYY from AGMARKNET into an ISO date string (YYYY-MM-DD).
 */
function parseGovDate(rawDate) {
  if (typeof rawDate !== "string") return null;
  const parts = rawDate.trim().split("/");
  if (parts.length !== 3) return null;

  const [dayStr, monthStr, yearStr] = parts;
  const day = Number(dayStr);
  const month = Number(monthStr);
  const year = Number(yearStr);

  if (!day || !month || !year || year < 2000) return null;

  const dateObj = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(dateObj.getTime())) return null;

  return dateObj.toISOString().slice(0, 10);
}

/**
 * Resolve include/exclude tokens for a crop so AGMARKNET variants match cleanly
 * (e.g., "Soybean" -> "Soyabean", "Rice" -> "Paddy(Basmati)", "Potato" skips "Sweet Potato").
 */
function getCropMatcher(crop) {
  const clean = String(crop || "").trim().toLowerCase();
  return CROP_MATCHERS[clean] || { include: clean ? [clean] : [], exclude: [] };
}

function buildCropAliases(crop) {
  return getCropMatcher(crop).include;
}

export function matchesCrop(recordCrop, requestedCrop) {
  if (!requestedCrop) return true;
  const target = String(recordCrop || "").toLowerCase();
  const { include, exclude } = getCropMatcher(requestedCrop);
  if (exclude.some((bad) => target.includes(bad))) return false;
  return include.some((alias) => target.includes(alias));
}

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesText(a, b) {
  if (!b) return true;
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

function isValidRecordPrice(rec) {
  return (
    Number.isFinite(rec?.minPrice) &&
    Number.isFinite(rec?.maxPrice) &&
    Number.isFinite(rec?.modalPrice) &&
    rec.minPrice >= MIN_VALID_PRICE_PER_QTL &&
    rec.modalPrice >= MIN_VALID_PRICE_PER_QTL &&
    rec.maxPrice >= rec.modalPrice
  );
}

/**
 * Normalize one raw data.gov.in record into our PriceRecord shape.
 * Returns null if required fields or numeric prices are invalid/corrupted.
 */
function normalizeGovRecord(raw) {
  if (!raw) return null;

  const date = parseGovDate(raw.arrival_date);
  const minPrice = Number(raw.min_price);
  const maxPrice = Number(raw.max_price);
  const modalPrice = Number(raw.modal_price);

  if (
    !date ||
    !raw.commodity ||
    !raw.state ||
    !raw.district ||
    !raw.market ||
    !isValidRecordPrice({ minPrice, maxPrice, modalPrice })
  ) {
    return null;
  }

  return {
    crop: String(raw.commodity).trim(),
    state: String(raw.state).trim(),
    district: String(raw.district).trim(),
    market: String(raw.market).trim(),
    date,
    minPrice,
    maxPrice,
    modalPrice,
  };
}

/**
 * Execute one timed request against data.gov.in with a dedicated 8-second timeout.
 */
async function requestGovApi(searchParams) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const url = `${DATA_GOV_ENDPOINT}?${searchParams.toString()}`;
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!response.ok) {
      throw new Error(`data.gov.in responded with status ${response.status}`);
    }
    const json = await response.json();
    return {
      records: Array.isArray(json?.records) ? json.records : [],
      total: Number(json?.total || 0),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch and cache normalized daily records for a whole state (or nationwide when state is empty).
 * Coalesces concurrent requests for the same state and never caches transient network errors.
 */
async function fetchStateRecordsFromGov(state = "") {
  const apiKey = process.env.DATA_GOV_API_KEY;
  if (!apiKey || apiKey === "your-data-gov-in-api-key") {
    return [];
  }

  const cleanState = String(state || "").trim();
  const cacheKey = cleanState ? cleanState.toLowerCase() : "__all__";
  const cached = stateResponseCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < GOV_CACHE_TTL_MS) {
    return cached.records;
  }

  const stateFailedAt = failedStateTimestamps.get(cacheKey) || 0;
  if (
    Date.now() - stateFailedAt < GOV_FAILURE_COOLDOWN_MS ||
    Date.now() - lastGlobalGovFailureAt < GOV_FAILURE_COOLDOWN_MS
  ) {
    return [];
  }

  if (inFlightStateFetches.has(cacheKey)) {
    return inFlightStateFetches.get(cacheKey);
  }

  const promise = (async () => {
    try {
      const page1Params = new URLSearchParams({
        "api-key": apiKey,
        format: "json",
        limit: cleanState ? "1000" : "500",
        offset: "0",
      });
      if (cleanState) page1Params.set("filters[state.keyword]", cleanState);

      const page1 = await requestGovApi(page1Params);
      let allRaw = page1.records;

      // States like Madhya Pradesh, Maharashtra, and Gujarat often exceed 1,000 daily lots
      if (cleanState && page1.total > page1.records.length && page1.records.length === 1000) {
        try {
          const page2Params = new URLSearchParams({
            "api-key": apiKey,
            format: "json",
            limit: "1000",
            offset: "1000",
            "filters[state.keyword]": cleanState,
          });
          const page2 = await requestGovApi(page2Params);
          allRaw = allRaw.concat(page2.records);
        } catch {
          // Keep page 1 records even if optional page 2 times out
        }
      }

      const normalized = allRaw.map(normalizeGovRecord).filter(Boolean);
      failedStateTimestamps.delete(cacheKey);
      lastGlobalGovFailureAt = 0;
      stateResponseCache.set(cacheKey, { timestamp: Date.now(), records: normalized });
      return normalized;
    } catch (error) {
      // Short 60s cooldown avoids hammering unreachable hosts (e.g. ECONNREFUSED) multiple times per page
      failedStateTimestamps.set(cacheKey, Date.now());
      const msg = String(error?.message || error).toLowerCase();
      if (msg.includes("fetch failed") || msg.includes("econnrefused") || msg.includes("abort")) {
        lastGlobalGovFailureAt = Date.now();
      }
      console.warn("fetchFromGov fallback triggered:", error?.message || error);
      return [];
    } finally {
      inFlightStateFetches.delete(cacheKey);
    }
  })();

  inFlightStateFetches.set(cacheKey, promise);
  return promise;
}

/**
 * Fetch and normalize daily mandi prices from data.gov.in (8-second timeout per request).
 * Supports state-scoped queries and nationwide commodity/recent queries.
 */
export async function fetchFromGov({ crop, state } = {}) {
  const cleanState = String(state || "").trim();
  const cleanCrop = String(crop || "").trim();

  if (cleanState) {
    const stateRecords = await fetchStateRecordsFromGov(cleanState);
    return stateRecords.filter(
      (rec) => matchesCrop(rec.crop, cleanCrop) && matchesText(rec.state, cleanState)
    );
  }

  const recentRecords = await fetchStateRecordsFromGov("");
  if (!cleanCrop) return recentRecords;
  return recentRecords.filter((rec) => matchesCrop(rec.crop, cleanCrop));
}

/**
 * Upsert normalized price records into MongoDB (unique on crop + market + date).
 */
export async function saveToDb(records) {
  if (!Array.isArray(records) || records.length === 0) return 0;

  try {
    await connectDB();

    const ops = records.map((rec) => ({
      updateOne: {
        filter: {
          crop: rec.crop,
          market: rec.market,
          date: new Date(`${String(rec.date).slice(0, 10)}T00:00:00.000Z`),
        },
        update: {
          $set: {
            state: rec.state,
            district: rec.district,
            minPrice: rec.minPrice,
            maxPrice: rec.maxPrice,
            modalPrice: rec.modalPrice,
          },
        },
        upsert: true,
      },
    }));

    const result = await PriceRecord.bulkWrite(ops, { ordered: false });
    dbHistoryCache.clear();
    return (result.upsertedCount || 0) + (result.modifiedCount || 0);
  } catch (error) {
    console.warn("saveToDb warning:", error?.message || error);
    return 0;
  }
}

/**
 * Schedule background MongoDB persistence once per state every 5 minutes using Next.js `after()`
 * so API responses never block on 1,000+ upserts (nor repeat across concurrent calls).
 */
function scheduleBackgroundSave(stateKey, records) {
  if (!Array.isArray(records) || records.length === 0) return;
  const key = stateKey ? stateKey.toLowerCase() : "__all__";
  const lastSaved = savedStateTimestamps.get(key) || 0;
  if (Date.now() - lastSaved < GOV_CACHE_TTL_MS) return;

  savedStateTimestamps.set(key, Date.now());
  const runSave = () => saveToDb(records);

  try {
    after(runSave);
  } catch {
    void runSave();
  }
}

/**
 * Load static 180-day fallback records from data/seed-prices.json.
 */
export async function loadSeed() {
  if (cachedSeedRecords) return cachedSeedRecords;

  const seedPath = path.join(process.cwd(), "data", "seed-prices.json");
  const raw = await readFile(seedPath, "utf8");
  const parsed = JSON.parse(raw);
  cachedSeedRecords = Array.isArray(parsed) ? parsed : [];
  return cachedSeedRecords;
}

/**
 * Filter a list of records by crop, optional state, valid prices, and optionally prefer exact district.
 */
function filterRecords(records, { crop, state, district, preferDistrict = true }) {
  const byCropAndState = records.filter(
    (rec) => isValidRecordPrice(rec) && matchesCrop(rec.crop, crop) && matchesText(rec.state, state)
  );

  if (preferDistrict && district) {
    const exactDistrict = byCropAndState.filter((rec) => matchesText(rec.district, district));
    if (exactDistrict.length > 0) {
      return exactDistrict;
    }
  }

  return byCropAndState;
}

/**
 * Query cached records from MongoDB for a given crop, optional state/district, and days.
 * Uses short-lived in-memory deduplication & projection so parallel insight lookups share one DB read.
 */
async function loadFromDb({ crop, state, district, days, preferDistrict = true }) {
  try {
    const cacheKey = `${String(crop || "").toLowerCase()}__${String(state || "").toLowerCase()}`;
    let formatted;
    const cached = dbHistoryCache.get(cacheKey);

    if (cached && Date.now() - cached.timestamp < DB_CACHE_TTL_MS) {
      formatted = cached.records;
    } else if (inFlightDbQueries.has(cacheKey)) {
      formatted = await inFlightDbQueries.get(cacheKey);
    } else {
      const dbPromise = (async () => {
        await connectDB();

        const aliases = buildCropAliases(crop).map(escapeRegex).filter(Boolean);
        const cropRegex = aliases.length > 0 ? new RegExp(aliases.join("|"), "i") : null;
        const query = {};
        if (cropRegex) query.crop = cropRegex;
        if (state) {
          query.state = new RegExp(`^${escapeRegex(state)}$`, "i");
        }

        const docs = await PriceRecord.find(query)
          .select("-_id crop state district market date minPrice maxPrice modalPrice")
          .sort({ date: 1 })
          .lean();

        const normalized = docs.map((doc) => ({
          crop: doc.crop,
          state: doc.state,
          district: doc.district,
          market: doc.market,
          date: new Date(doc.date).toISOString().slice(0, 10),
          minPrice: doc.minPrice,
          maxPrice: doc.maxPrice,
          modalPrice: doc.modalPrice,
        }));

        dbHistoryCache.set(cacheKey, { timestamp: Date.now(), records: normalized });
        return normalized;
      })().finally(() => {
        inFlightDbQueries.delete(cacheKey);
      });

      inFlightDbQueries.set(cacheKey, dbPromise);
      formatted = await dbPromise;
    }

    const scoped = filterRecords(formatted, { crop, state, district, preferDistrict });
    return sliceByDays(scoped, days);
  } catch (error) {
    console.warn("loadFromDb warning:", error?.message || error);
    return [];
  }
}

/**
 * Keep only records within the trailing `days` window relative to the latest available date.
 */
function sliceByDays(records, days) {
  if (!days || records.length === 0) return records;
  const sortedDates = records.map((r) => r.date).sort();
  const latestIso = sortedDates[sortedDates.length - 1];
  const latestMs = new Date(`${latestIso}T00:00:00.000Z`).getTime();
  const cutoffMs = latestMs - (days - 1) * 24 * 60 * 60 * 1000;

  return records.filter((r) => new Date(`${r.date}T00:00:00.000Z`).getTime() >= cutoffMs);
}

/**
 * Combine multiple record sets cleanly without duplicates per market + date.
 */
function mergeRecords(baseRecords, overlayRecords) {
  const byKey = new Map();
  const makeKey = (rec) =>
    `${String(rec.crop || "").toLowerCase()}__${String(rec.market || "").toLowerCase()}__${String(rec.district || "").toLowerCase()}__${rec.date}`;

  for (const rec of baseRecords) {
    byKey.set(makeKey(rec), rec);
  }
  for (const rec of overlayRecords) {
    byKey.set(makeKey(rec), rec);
  }
  return Array.from(byKey.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * If multi-day history has fewer than 3 distinct dates (e.g. first live API call),
 * fill older dates from seed records while keeping live/DB records on matching dates.
 */
function mergeSparseHistory(primaryRecords, fallbackRecords, days) {
  const uniqueDates = new Set(primaryRecords.map((r) => r.date));
  if (uniqueDates.size >= 3 || fallbackRecords.length === 0) {
    return sliceByDays(primaryRecords, days);
  }

  return sliceByDays(mergeRecords(fallbackRecords, primaryRecords), days);
}

/**
 * Main entry point:
 * 1. Try data.gov.in live API and save fetched records to MongoDB.
 * 2. Fall back to cached MongoDB records if API fails/empty.
 * 3. Fall back to data/seed-prices.json if MongoDB has no matching records.
 * Returns { data, source: "live" | "cached" | "sample" }.
 */
export async function getPrices({ crop, state, district, days, preferDistrict = true } = {}) {
  // 1. Live government API (cached in memory for 5m; DB upserts scheduled non-blocking via `after`)
  const govRecords = await fetchFromGov({ crop, state, district });
  if (govRecords.length > 0) {
    scheduleBackgroundSave(state || "__all__", govRecords);

    const filteredLive = filterRecords(govRecords, { crop, state, district, preferDistrict });
    if (days) {
      const dbHistory = await loadFromDb({ crop, state, district, days, preferDistrict });
      const combinedPrimary = mergeRecords(dbHistory, filteredLive);
      const seedRecords = await loadSeed();
      const filteredSeed = filterRecords(seedRecords, { crop, state, district, preferDistrict });
      return {
        data: mergeSparseHistory(combinedPrimary, filteredSeed, days),
        source: "live",
      };
    }

    if (filteredLive.length > 0) {
      return { data: sliceByDays(filteredLive, days), source: "live" };
    }
  }

  // 2. Cached MongoDB records
  const dbRecords = await loadFromDb({ crop, state, district, days, preferDistrict });
  if (dbRecords.length > 0) {
    if (days) {
      const seedRecords = await loadSeed();
      const filteredSeed = filterRecords(seedRecords, { crop, state, district, preferDistrict });
      return {
        data: mergeSparseHistory(dbRecords, filteredSeed, days),
        source: "cached",
      };
    }
    return { data: dbRecords, source: "cached" };
  }

  // 3. Local 180-day seed JSON fallback
  const seedRecords = await loadSeed();
  const filteredSeed = filterRecords(seedRecords, { crop, state, district, preferDistrict });
  return {
    data: sliceByDays(filteredSeed, days),
    source: "sample",
  };
}
