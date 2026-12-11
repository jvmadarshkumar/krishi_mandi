import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import PriceAlert from "@/models/PriceAlert";

function formatAlert(doc) {
  return {
    id: doc._id.toString(),
    crop: doc.crop,
    state: doc.state,
    district: doc.district,
    condition: doc.condition,
    targetPrice: doc.targetPrice,
    isActive: Boolean(doc.isActive),
    lastCheckedAt: doc.lastCheckedAt || null,
    triggeredAt: doc.triggeredAt || null,
    lastTriggeredPrice: doc.lastTriggeredPrice ?? null,
    createdAt: doc.createdAt,
  };
}

/**
 * GET /api/alerts
 * Protected route: lists all price alerts created by the logged-in farmer.
 */
export async function GET() {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    await connectDB();
    const docs = await PriceAlert.find({ userId: authUser.userId })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    return NextResponse.json({ alerts: docs.map(formatAlert) }, { status: 200 });
  } catch (error) {
    console.error("GET /api/alerts error:", error);
    return NextResponse.json({ error: "Unable to load price alerts." }, { status: 500 });
  }
}

/**
 * POST /api/alerts
 * Protected route: creates a new target price alert (up to 10 active alerts per farmer).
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
    const condition = body?.condition === "below" ? "below" : "above";
    const targetPrice = Number(body?.targetPrice);

    if (!crop || !state || !district) {
      return NextResponse.json(
        { error: "Crop, state, and district are required." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(targetPrice) || targetPrice < 50 || targetPrice > 200000) {
      return NextResponse.json(
        { error: "Target price must be between ₹50 and ₹2,00,000/qtl." },
        { status: 400 }
      );
    }

    await connectDB();
    const activeCount = await PriceAlert.countDocuments({
      userId: authUser.userId,
      isActive: true,
    });
    if (activeCount >= 10) {
      return NextResponse.json(
        { error: "You can have up to 10 active price alerts at a time." },
        { status: 400 }
      );
    }

    const created = await PriceAlert.create({
      userId: authUser.userId,
      email: authUser.email,
      name: authUser.name,
      crop,
      state,
      district,
      condition,
      targetPrice: Math.round(targetPrice),
      isActive: true,
    });

    return NextResponse.json({ alert: formatAlert(created) }, { status: 201 });
  } catch (error) {
    console.error("POST /api/alerts error:", error);
    return NextResponse.json({ error: "Unable to create price alert." }, { status: 500 });
  }
}

/**
 * DELETE /api/alerts?id=...
 * Protected route: deletes one price alert owned by the logged-in farmer.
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
      return NextResponse.json({ error: "Alert ID is required." }, { status: 400 });
    }

    await connectDB();
    const deleted = await PriceAlert.findOneAndDelete({
      _id: id,
      userId: authUser.userId,
    });
    if (!deleted) {
      return NextResponse.json({ error: "Alert not found." }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id }, { status: 200 });
  } catch (error) {
    console.error("DELETE /api/alerts error:", error);
    return NextResponse.json({ error: "Unable to delete price alert." }, { status: 500 });
  }
}
