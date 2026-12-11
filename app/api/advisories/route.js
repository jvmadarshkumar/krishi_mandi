import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Advisory from "@/models/Advisory";

/**
 * GET /api/advisories?state=Punjab
 * Returns active admin advisories matching "All" or the requested state.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  try {
    const state = searchParams.get("state")?.trim() || "";

    await connectDB();
    const filter = { active: true };
    if (state) {
      filter.state = { $in: ["All", state] };
    }

    const docs = await Advisory.find(filter).sort({ createdAt: -1 }).limit(5).lean();
    const advisories = docs.map((d) => ({
      id: d._id.toString(),
      title: d.title,
      message: d.message,
      severity: d.severity || "info",
      state: d.state || "All",
      createdAt: d.createdAt,
    }));

    return NextResponse.json({ advisories }, { status: 200 });
  } catch (error) {
    console.error("GET /api/advisories error:", error);
    return NextResponse.json({ advisories: [] }, { status: 200 });
  }
}
