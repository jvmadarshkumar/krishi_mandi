/**
 * Pure calculation helpers for the Profit Planner (/planner).
 * Plain JavaScript, beginner-friendly, zero side effects.
 */

export const COST_CATEGORIES = [
  "seeds",
  "fertilizer",
  "pesticide",
  "labour",
  "irrigation",
  "machinery",
  "transport",
  "other",
];

// Sensible percentage splits used when prefilling breakdown from crops.json costPerAcre
export const DEFAULT_COST_SHARES = {
  seeds: 0.15,
  fertilizer: 0.18,
  pesticide: 0.1,
  labour: 0.25,
  irrigation: 0.08,
  machinery: 0.12,
  transport: 0.07,
  other: 0.05,
};

const MONTH_NAME_TO_INDEX = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

/**
 * Clamp a value to a finite non-negative number.
 */
function nonNegative(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

/**
 * Split a crop's flat `costPerAcre` into editable per-acre categories.
 * Adjusts the final "other" category so the sum always equals `costPerAcre`.
 */
export function buildDefaultCostBreakdown(costPerAcre) {
  const total = Math.round(nonNegative(costPerAcre, 0));
  const breakdown = {};
  let assignedSum = 0;

  for (let i = 0; i < COST_CATEGORIES.length - 1; i += 1) {
    const key = COST_CATEGORIES[i];
    const value = Math.round(total * DEFAULT_COST_SHARES[key]);
    breakdown[key] = value;
    assignedSum += value;
  }

  breakdown.other = Math.max(0, total - assignedSum);
  return breakdown;
}

/**
 * Sum all per-acre cost breakdown entries.
 */
export function sumCostPerAcre(costsPerAcre = {}) {
  return COST_CATEGORIES.reduce((sum, key) => sum + nonNegative(costsPerAcre[key], 0), 0);
}

/**
 * Total crop production in quintals = yieldPerAcre * landAcres.
 */
export function calculateTotalProduction(yieldPerAcre, landAcres) {
  const yieldVal = nonNegative(yieldPerAcre, 0);
  const landVal = nonNegative(landAcres, 0);
  return Number((yieldVal * landVal).toFixed(2));
}

/**
 * Total farm cultivation cost across all acres = (sum of per-acre costs) * landAcres.
 */
export function calculateTotalCost(costsPerAcre, landAcres) {
  const costPerAcreTotal = Math.round(sumCostPerAcre(costsPerAcre));
  const totalCost = Math.round(costPerAcreTotal * nonNegative(landAcres, 0));
  return { costPerAcreTotal, totalCost };
}

/**
 * Break-even price per quintal = totalCost / totalProduction.
 */
export function calculateBreakEvenPrice(totalCost, totalProduction) {
  const prod = nonNegative(totalProduction, 0);
  if (prod <= 0) return 0;
  return Math.round(nonNegative(totalCost, 0) / prod);
}

/**
 * Compute how many months ahead a target calendar month (e.g. "October") sits
 * from `referenceDate`. Returns 0 when the current month is already the best month.
 */
export function getMonthsUntilMonth(monthName, referenceDate = null) {
  const key = String(monthName || "").trim().toLowerCase();
  const targetIndex = MONTH_NAME_TO_INDEX[key];
  if (targetIndex === undefined || !(referenceDate instanceof Date)) return 2;

  const currentIndex = referenceDate.getMonth();
  return (targetIndex - currentIndex + 12) % 12;
}

/**
 * Evaluate a single selling scenario cleanly.
 */
export function evaluateScenario({
  id,
  pricePerQuintal,
  monthsHeld = 0,
  totalProduction,
  totalCost,
  landAcres,
  storageCostPerQtlMonth = 15,
  shrinkagePctPerMonth = 1,
  applyWhatIf = true,
  whatIfPercent = 0,
  meta = {},
}) {
  const rawPrice = nonNegative(pricePerQuintal, 0);
  const multiplier = applyWhatIf ? 1 + (Number(whatIfPercent) || 0) / 100 : 1;
  const effectivePrice = Math.max(0, Math.round(rawPrice * multiplier));

  const months = nonNegative(monthsHeld, 0);
  const revenue = Math.round(nonNegative(totalProduction, 0) * effectivePrice);
  const storageCost = Math.round(
    nonNegative(totalProduction, 0) * nonNegative(storageCostPerQtlMonth, 0) * months
  );

  // Shrinkage increases linearly by month up to 95% max cap
  const shrinkageFactor = Math.min(0.95, (nonNegative(shrinkagePctPerMonth, 0) / 100) * months);
  const shrinkageLoss = Math.round(revenue * shrinkageFactor);

  const netProfit = Math.round(revenue - storageCost - shrinkageLoss - nonNegative(totalCost, 0));
  const safeAcres = nonNegative(landAcres, 0);
  const profitPerAcre = safeAcres > 0 ? Math.round(netProfit / safeAcres) : 0;
  const profitMarginPct = revenue > 0 ? Number(((netProfit / revenue) * 100).toFixed(1)) : 0;

  return {
    id,
    basePrice: Math.round(rawPrice),
    effectivePrice,
    monthsHeld: months,
    revenue,
    storageCost,
    shrinkageLoss,
    netProfit,
    profitPerAcre,
    profitMarginPct,
    isProfit: netProfit >= 0,
    isBest: false,
    diffVsToday: 0,
    ...meta,
  };
}

/**
 * Evaluate all available scenarios, pick the highest net profit winner,
 * determine the core selling verdict ("Sell now", "Wait 2-3 weeks", "Hold until <month>"),
 * and flag if prices sit below the break-even cost per quintal.
 */
export function calculateProfitPlan({
  yieldPerAcre = 0,
  landAcres = 0,
  costsPerAcre = {},
  storageCostPerQtlMonth = 15,
  shrinkagePctPerMonth = 1,
  todayPrice = 0,
  forecast30Price = 0,
  bestMonthName = "",
  bestMonthPrice = 0,
  mspPrice = 0,
  customPrice = 0,
  whatIfPercent = 0,
  referenceDate = null,
}) {
  const safeAcres = nonNegative(landAcres, 0);
  const totalProduction = calculateTotalProduction(yieldPerAcre, safeAcres);
  const { costPerAcreTotal, totalCost } = calculateTotalCost(costsPerAcre, safeAcres);
  const breakEvenPrice = calculateBreakEvenPrice(totalCost, totalProduction);

  if (totalProduction <= 0) {
    return {
      totalProduction: 0,
      costPerAcreTotal,
      totalCost,
      breakEvenPrice: 0,
      scenarios: [],
      bestScenario: null,
      bestTimingScenario: null,
      verdictType: "sellNow",
      verdictMonth: "",
      canonicalVerdict: "Sell now",
      verdictGainVsToday: 0,
      timingGainVsToday: 0,
      isBestBelowBreakEven: false,
      isTodayBelowBreakEven: false,
    };
  }

  const rawScenarios = [];

  if (nonNegative(todayPrice, 0) > 0) {
    rawScenarios.push(
      evaluateScenario({
        id: "today",
        pricePerQuintal: todayPrice,
        monthsHeld: 0,
        totalProduction,
        totalCost,
        landAcres: safeAcres,
        storageCostPerQtlMonth,
        shrinkagePctPerMonth,
        applyWhatIf: true,
        whatIfPercent,
      })
    );
  }

  if (nonNegative(forecast30Price, 0) > 0) {
    rawScenarios.push(
      evaluateScenario({
        id: "wait3weeks",
        pricePerQuintal: forecast30Price,
        monthsHeld: 1,
        totalProduction,
        totalCost,
        landAcres: safeAcres,
        storageCostPerQtlMonth,
        shrinkagePctPerMonth,
        applyWhatIf: true,
        whatIfPercent,
      })
    );
  }

  if (nonNegative(bestMonthPrice, 0) > 0 && bestMonthName) {
    const monthsUntilBest = getMonthsUntilMonth(bestMonthName, referenceDate);
    if (monthsUntilBest > 0) {
      rawScenarios.push(
        evaluateScenario({
          id: "holdBestMonth",
          pricePerQuintal: bestMonthPrice,
          monthsHeld: monthsUntilBest,
          totalProduction,
          totalCost,
          landAcres: safeAcres,
          storageCostPerQtlMonth,
          shrinkagePctPerMonth,
          applyWhatIf: true,
          whatIfPercent,
          meta: { monthName: bestMonthName },
        })
      );
    }
  }

  if (nonNegative(mspPrice, 0) > 0) {
    rawScenarios.push(
      evaluateScenario({
        id: "msp",
        pricePerQuintal: mspPrice,
        monthsHeld: 0,
        totalProduction,
        totalCost,
        landAcres: safeAcres,
        storageCostPerQtlMonth,
        shrinkagePctPerMonth,
        applyWhatIf: false, // Govt MSP acts as a fixed floor independent of market swings
        whatIfPercent: 0,
      })
    );
  }

  if (nonNegative(customPrice, 0) > 0) {
    rawScenarios.push(
      evaluateScenario({
        id: "custom",
        pricePerQuintal: customPrice,
        monthsHeld: 0,
        totalProduction,
        totalCost,
        landAcres: safeAcres,
        storageCostPerQtlMonth,
        shrinkagePctPerMonth,
        applyWhatIf: true,
        whatIfPercent,
      })
    );
  }

  const todayScenario = rawScenarios.find((s) => s.id === "today") || null;

  // Pick overall best scenario by net profit
  let bestScenario = null;
  for (const sc of rawScenarios) {
    if (!bestScenario || sc.netProfit > bestScenario.netProfit) {
      bestScenario = sc;
    }
  }

  const scenarios = rawScenarios.map((sc) => ({
    ...sc,
    isBest: Boolean(bestScenario && sc.id === bestScenario.id),
    diffVsToday: todayScenario ? sc.netProfit - todayScenario.netProfit : 0,
  }));

  const updatedBest = scenarios.find((s) => s.isBest) || null;

  // Determine canonical timing verdict ("Sell now", "Wait 2-3 weeks", "Hold until <month>")
  const timingPool = scenarios.filter((s) =>
    ["today", "wait3weeks", "holdBestMonth"].includes(s.id)
  );
  const bestTiming =
    timingPool.reduce(
      (best, cur) => (!best || cur.netProfit > best.netProfit ? cur : best),
      null
    ) || updatedBest;

  let verdictType = "sellNow";
  let verdictMonth = "";
  let canonicalVerdict = "Sell now";

  if (bestTiming?.id === "wait3weeks") {
    verdictType = "waitWeeks";
    canonicalVerdict = "Wait 2-3 weeks";
  } else if (bestTiming?.id === "holdBestMonth" && bestTiming.monthName) {
    verdictType = "holdMonth";
    verdictMonth = bestTiming.monthName;
    canonicalVerdict = `Hold until ${bestTiming.monthName}`;
  }

  const verdictGainVsToday =
    updatedBest && todayScenario ? updatedBest.netProfit - todayScenario.netProfit : 0;
  const timingGainVsToday =
    bestTiming && todayScenario ? bestTiming.netProfit - todayScenario.netProfit : 0;

  const isBestBelowBreakEven = Boolean(
    updatedBest && breakEvenPrice > 0 && updatedBest.effectivePrice < breakEvenPrice
  );
  const isTodayBelowBreakEven = Boolean(
    todayScenario && breakEvenPrice > 0 && todayScenario.effectivePrice < breakEvenPrice
  );

  return {
    totalProduction,
    costPerAcreTotal,
    totalCost,
    breakEvenPrice,
    scenarios,
    bestScenario: updatedBest,
    bestTimingScenario: bestTiming,
    verdictType,
    verdictMonth,
    canonicalVerdict,
    verdictGainVsToday,
    timingGainVsToday,
    isBestBelowBreakEven,
    isTodayBelowBreakEven,
  };
}
