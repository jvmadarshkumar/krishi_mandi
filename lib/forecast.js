/**
 * Plain JavaScript price trend & selling-window helpers (no ML libraries).
 */

const MONTH_FULL_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * Extract a numeric price from either a raw number or a history object ({ modalPrice }).
 */
function toNumber(item) {
  if (typeof item === "number") return Number.isFinite(item) ? item : 0;
  return Number(item?.modalPrice ?? 0);
}

/**
 * Calculate a simple moving average over `prices` with the given `window` size.
 */
export function movingAverage(prices, window = 7) {
  if (!Array.isArray(prices) || prices.length === 0) return [];
  const win = Math.max(1, Number(window) || 1);

  return prices.map((_, index) => {
    const start = Math.max(0, index - win + 1);
    const slice = prices.slice(start, index + 1);
    const sum = slice.reduce((acc, item) => acc + toNumber(item), 0);
    return Math.round(sum / slice.length);
  });
}

/**
 * Ordinary least-squares linear regression over a numeric array.
 * Returns { slope, intercept } where x is the 0-based index.
 */
export function linearRegression(prices) {
  if (!Array.isArray(prices) || prices.length === 0) {
    return { slope: 0, intercept: 0 };
  }
  if (prices.length === 1) {
    return { slope: 0, intercept: toNumber(prices[0]) };
  }

  const n = prices.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (let i = 0; i < n; i += 1) {
    const y = toNumber(prices[i]);
    sumX += i;
    sumY += y;
    sumXY += i * y;
    sumXX += i * i;
  }

  const denominator = n * sumXX - sumX * sumX;
  const slope = denominator === 0 ? 0 : (n * sumXY - sumX * sumY) / denominator;
  const intercept = (sumY - slope * sumX) / n;

  return { slope, intercept };
}

/**
 * Forecast future prices for the next 7 and 30 days using moving-average smoothing
 * combined with linear regression over the recent 30 days of history.
 */
export function forecastPrices(history, daysAhead = 30) {
  if (!Array.isArray(history) || history.length === 0) {
    return { next7: [], next30: [], day7Price: 0, day30Price: 0 };
  }

  // Use the most recent 30 points so seasonal turns carry weight without old noise
  const recent = history.slice(-30);
  const smoothed = movingAverage(recent, 5);
  const { slope } = linearRegression(smoothed);

  const lastPoint = recent[recent.length - 1];
  const lastPrice = toNumber(lastPoint);
  const lastDateStr = lastPoint?.date || new Date().toISOString().slice(0, 10);
  const parsedMs = new Date(`${lastDateStr}T00:00:00.000Z`).getTime();
  const baseDateMs = Number.isNaN(parsedMs) ? Date.now() : parsedMs;

  // Gently damp the daily slope so 30-day projections stay realistic (within ±20%)
  const minFloor = Math.round(lastPrice * 0.8);
  const maxCeil = Math.round(lastPrice * 1.2);
  const horizon = Math.max(1, Number(daysAhead) || 30);

  const allPredictions = [];
  for (let step = 1; step <= horizon; step += 1) {
    // Damp slope slightly over longer horizons
    const dampedStep = step * (1 - step * 0.006);
    const rawProjected = Math.round(lastPrice + slope * dampedStep);
    const predictedPrice = Math.min(maxCeil, Math.max(minFloor, rawProjected));
    const dateIso = new Date(baseDateMs + step * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    allPredictions.push({
      dayOffset: step,
      date: dateIso,
      predictedPrice,
    });
  }

  const next7 = allPredictions.slice(0, 7);
  const next30 = allPredictions.slice(0, 30);

  return {
    next7,
    next30,
    day7Price: next7[next7.length - 1]?.predictedPrice ?? lastPrice,
    day30Price: next30[next30.length - 1]?.predictedPrice ?? lastPrice,
  };
}

/**
 * Determine whether recent prices are "rising", "falling", or "stable"
 * based on the recent 21-day regression slope relative to average price.
 */
export function getTrend(history) {
  if (!Array.isArray(history) || history.length < 3) return "stable";

  const recent = history.slice(-21).map(toNumber);
  const { slope } = linearRegression(recent);
  const avgPrice = recent.reduce((acc, v) => acc + v, 0) / recent.length;

  if (avgPrice <= 0) return "stable";

  const relativeWindowMove = (slope * recent.length) / avgPrice;
  if (relativeWindowMove > 0.015) return "rising";
  if (relativeWindowMove < -0.015) return "falling";
  return "stable";
}

/**
 * Group 180-day history by calendar month, compute average modal price per month,
 * find the top month(s), rank the current month, and recommend when to sell.
 */
export function bestSellingWindow(history) {
  if (!Array.isArray(history) || history.length === 0) {
    return {
      monthlyAverages: [],
      bestMonths: [],
      currentMonthRank: 1,
      recommendation: "Sell now",
    };
  }

  // Group records by year-month key so chronological order stays exact
  const byMonth = new Map();
  for (const item of history) {
    if (!item?.date) continue;
    const dt = new Date(`${String(item.date).slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(dt.getTime())) continue;

    const year = dt.getUTCFullYear();
    const monthIndex = dt.getUTCMonth();
    const key = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

    if (!byMonth.has(key)) {
      byMonth.set(key, {
        key,
        year,
        monthIndex,
        monthShort: MONTH_SHORT_NAMES[monthIndex],
        monthFull: MONTH_FULL_NAMES[monthIndex],
        prices: [],
      });
    }
    byMonth.get(key).prices.push(toNumber(item));
  }

  // Chronological monthly averages
  const chronological = Array.from(byMonth.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((m) => ({
      key: m.key,
      month: m.monthShort,
      monthFull: m.monthFull,
      avgModalPrice: Math.round(m.prices.reduce((s, n) => s + n, 0) / m.prices.length),
    }));

  if (chronological.length === 0) {
    return {
      monthlyAverages: [],
      bestMonths: [],
      currentMonthRank: 1,
      recommendation: "Sell now",
    };
  }

  // Rank months from highest average price (rank 1) to lowest
  const ranked = [...chronological].sort((a, b) => b.avgModalPrice - a.avgModalPrice);
  const rankMap = new Map(ranked.map((m, idx) => [m.key, idx + 1]));

  const now = new Date();
  const realCurrentKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const hasRealCurrent = chronological.some((m) => m.key === realCurrentKey);
  const currentKey = hasRealCurrent
    ? realCurrentKey
    : chronological[chronological.length - 1].key;
  const currentMonthRank = rankMap.get(currentKey) || 1;
  const bestMonths = ranked.slice(0, 2).map((m) => m.monthFull);
  const topMonth = ranked[0];
  const trend = getTrend(history);

  let recommendation = "Sell now";
  if (currentMonthRank === 1 || topMonth.key === currentKey || trend === "falling") {
    recommendation = "Sell now";
  } else if (trend === "rising" && currentMonthRank <= 3) {
    recommendation = "Wait 2-3 weeks";
  } else {
    recommendation = `Hold until ${topMonth.monthFull}`;
  }

  const monthlyAverages = chronological.map((m) => {
    const rank = rankMap.get(m.key) || chronological.length;
    return {
      ...m,
      rank,
      isBest: rank === 1,
      isGood: rank === 2,
      isCurrent: m.key === currentKey,
    };
  });

  return {
    monthlyAverages,
    bestMonths,
    currentMonthRank,
    recommendation,
  };
}
