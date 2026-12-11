import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { COST_CATEGORIES } from "@/lib/planner";
import Plan from "@/models/Plan";

/**
 * Validate and sanitize the `inputs` payload submitted by the client.
 */
function sanitizePlanInputs(rawInputs) {
  if (!rawInputs || typeof rawInputs !== "object") {
    return { error: "Plan inputs are required." };
  }

  const crop = typeof rawInputs.crop === "string" ? rawInputs.crop.trim() : "";
  const state = typeof rawInputs.state === "string" ? rawInputs.state.trim() : "";
  const district = typeof rawInputs.district === "string" ? rawInputs.district.trim() : "";
  const landAcres = Number(rawInputs.landAcres);
  const yieldPerAcre = Number(rawInputs.yieldPerAcre);
  const storageCostPerQtlMonth = Number(rawInputs.storageCostPerQtlMonth ?? 15);
  const shrinkagePctPerMonth = Number(rawInputs.shrinkagePctPerMonth ?? 1);
  const whatIfPercent = Number(rawInputs.whatIfPercent ?? 0);

  if (!crop || !state || !district) {
    return { error: "Crop, state, and district are required." };
  }
  if (!Number.isFinite(landAcres) || landAcres < 0.1 || landAcres > 10000) {
    return { error: "Land area must be between 0.1 and 10,000 acres." };
  }
  if (!Number.isFinite(yieldPerAcre) || yieldPerAcre <= 0 || yieldPerAcre > 5000) {
    return { error: "Expected yield per acre must be greater than 0." };
  }
  if (!Number.isFinite(storageCostPerQtlMonth) || storageCostPerQtlMonth < 0) {
    return { error: "Storage cost must be 0 or greater." };
  }
  if (
    !Number.isFinite(shrinkagePctPerMonth) ||
    shrinkagePctPerMonth < 0 ||
    shrinkagePctPerMonth > 100
  ) {
    return { error: "Shrinkage percentage must be between 0 and 100." };
  }
  if (!Number.isFinite(whatIfPercent) || whatIfPercent < -50 || whatIfPercent > 50) {
    return { error: "What-if price adjustment must be between -50% and +50%." };
  }

  const rawCosts = rawInputs.costsPerAcre;
  if (!rawCosts || typeof rawCosts !== "object") {
    return { error: "Per-acre cost breakdown is required." };
  }

  const costsPerAcre = {};
  for (const category of COST_CATEGORIES) {
    const val = Number(rawCosts[category] ?? 0);
    if (!Number.isFinite(val) || val < 0) {
      return { error: `Cost for '${category}' must be a non-negative number.` };
    }
    costsPerAcre[category] = Math.round(val);
  }

  const mspRaw =
    rawInputs.mspPrice === "" || rawInputs.mspPrice === null || rawInputs.mspPrice === undefined
      ? null
      : Number(rawInputs.mspPrice);
  if (mspRaw !== null && (!Number.isFinite(mspRaw) || mspRaw < 0)) {
    return { error: "MSP must be a valid positive number or left blank." };
  }

  const customRaw =
    rawInputs.customPrice === "" ||
    rawInputs.customPrice === null ||
    rawInputs.customPrice === undefined
      ? null
      : Number(rawInputs.customPrice);
  if (customRaw !== null && (!Number.isFinite(customRaw) || customRaw < 0)) {
    return { error: "Custom selling price must be a valid positive number or left blank." };
  }

  return {
    data: {
      crop,
      state,
      district,
      landAcres,
      yieldPerAcre,
      costsPerAcre,
      storageCostPerQtlMonth,
      shrinkagePctPerMonth,
      mspPrice: mspRaw,
      customPrice: customRaw,
      whatIfPercent,
    },
  };
}

/**
 * Validate and sanitize calculated results stored alongside the plan.
 */
function sanitizePlanResults(rawResults) {
  if (!rawResults || typeof rawResults !== "object") {
    return { error: "Calculated plan results are required." };
  }

  const totalProduction = Number(rawResults.totalProduction);
  const totalCost = Number(rawResults.totalCost);
  const breakEvenPrice = Number(rawResults.breakEvenPrice);
  const scenarios = Array.isArray(rawResults.scenarios) ? rawResults.scenarios : [];

  if (
    !Number.isFinite(totalProduction) ||
    totalProduction <= 0 ||
    !Number.isFinite(totalCost) ||
    totalCost < 0 ||
    !Number.isFinite(breakEvenPrice) ||
    breakEvenPrice < 0 ||
    scenarios.length === 0
  ) {
    return { error: "Calculated totals and scenarios must be valid." };
  }

  const cleanBest =
    rawResults.bestScenario && typeof rawResults.bestScenario === "object"
      ? {
          id: String(rawResults.bestScenario.id || "today"),
          effectivePrice: Number(rawResults.bestScenario.effectivePrice || 0),
          revenue: Number(rawResults.bestScenario.revenue || 0),
          netProfit: Number(rawResults.bestScenario.netProfit || 0),
          profitMarginPct: Number(rawResults.bestScenario.profitMarginPct || 0),
        }
      : null;

  return {
    data: {
      totalProduction,
      costPerAcreTotal: Number(rawResults.costPerAcreTotal || 0),
      totalCost,
      breakEvenPrice,
      verdictType: String(rawResults.verdictType || "sellNow"),
      verdictMonth: String(rawResults.verdictMonth || ""),
      canonicalVerdict: String(rawResults.canonicalVerdict || "Sell now"),
      verdictGainVsToday: Number(rawResults.verdictGainVsToday || 0),
      isBestBelowBreakEven: Boolean(rawResults.isBestBelowBreakEven),
      bestScenario: cleanBest,
      scenarios: scenarios.slice(0, 6).map((sc) => ({
        id: String(sc.id || ""),
        effectivePrice: Number(sc.effectivePrice || 0),
        monthsHeld: Number(sc.monthsHeld || 0),
        revenue: Number(sc.revenue || 0),
        storageCost: Number(sc.storageCost || 0),
        shrinkageLoss: Number(sc.shrinkageLoss || 0),
        netProfit: Number(sc.netProfit || 0),
        profitPerAcre: Number(sc.profitPerAcre || 0),
        profitMarginPct: Number(sc.profitMarginPct || 0),
        isBest: Boolean(sc.isBest),
        monthName: typeof sc.monthName === "string" ? sc.monthName : "",
      })),
    },
  };
}

/**
 * GET /api/plans
 * Protected route: returns the logged-in user's last 3 saved Profit Planner entries.
 */
export async function GET() {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    await connectDB();
    const docs = await Plan.find({ userId: authUser.userId })
      .sort({ createdAt: -1 })
      .limit(3)
      .lean();

    const plans = docs.map((doc) => ({
      id: doc._id.toString(),
      inputs: doc.inputs,
      results: doc.results,
      createdAt: doc.createdAt,
    }));

    return NextResponse.json({ plans }, { status: 200 });
  } catch (error) {
    console.error("Get plans error:", error);
    return NextResponse.json(
      { error: "Unable to load saved plans right now." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/plans
 * Protected route: saves a validated Profit Planner run for the logged-in farmer.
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

    const inputCheck = sanitizePlanInputs(body?.inputs);
    if (inputCheck.error) {
      return NextResponse.json({ error: inputCheck.error }, { status: 400 });
    }

    const resultCheck = sanitizePlanResults(body?.results);
    if (resultCheck.error) {
      return NextResponse.json({ error: resultCheck.error }, { status: 400 });
    }

    await connectDB();
    const created = await Plan.create({
      userId: authUser.userId,
      inputs: inputCheck.data,
      results: resultCheck.data,
    });

    return NextResponse.json(
      {
        plan: {
          id: created._id.toString(),
          inputs: created.inputs,
          results: created.results,
          createdAt: created.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Save plan error:", error);
    return NextResponse.json(
      { error: "Unable to save profit plan right now." },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/plans?id=...
 * Protected route: deletes one saved Profit Planner run owned by the logged-in farmer.
 */
export async function DELETE(request) {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim() || "";
    if (!id) {
      return NextResponse.json({ error: "Plan ID is required." }, { status: 400 });
    }

    await connectDB();
    const deleted = await Plan.findOneAndDelete({ _id: id, userId: authUser.userId });
    if (!deleted) {
      return NextResponse.json({ error: "Plan not found." }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id }, { status: 200 });
  } catch (error) {
    console.error("Delete plan error:", error);
    return NextResponse.json(
      { error: "Unable to delete profit plan right now." },
      { status: 500 }
    );
  }
}
