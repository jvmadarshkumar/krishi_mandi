import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { evaluatePriceAlerts } from "@/lib/alerts";

/**
 * POST /api/alerts/check
 * Protected route: lets the logged-in farmer immediately check all their active price alerts.
 */
export async function POST() {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const summary = await evaluatePriceAlerts({ userId: authUser.userId });
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    console.error("POST /api/alerts/check error:", error);
    return NextResponse.json(
      { error: "Unable to check price alerts right now." },
      { status: 500 }
    );
  }
}
