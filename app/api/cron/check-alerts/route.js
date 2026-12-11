import { NextResponse } from "next/server";
import { evaluatePriceAlerts } from "@/lib/alerts";

/**
 * GET /api/cron/check-alerts
 * Scheduled Vercel Cron job endpoint: evaluates active price alerts across all users.
 * If CRON_SECRET is configured, requires `Authorization: Bearer <CRON_SECRET>`.
 */
export async function GET(request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = request.headers.get("authorization") || "";
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }
  }

  try {
    const summary = await evaluatePriceAlerts();
    return NextResponse.json({ ok: true, ...summary }, { status: 200 });
  } catch (error) {
    console.error("GET /api/cron/check-alerts error:", error);
    return NextResponse.json({ error: "Cron check failed." }, { status: 500 });
  }
}
