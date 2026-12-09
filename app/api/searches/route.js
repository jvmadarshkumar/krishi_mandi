import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import Search from "@/models/Search";

/**
 * GET /api/searches
 * Protected route: returns the logged-in user's last 5 saved farm searches.
 */
export async function GET() {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    await connectDB();
    const searches = await Search.find({ userId: authUser.userId })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    const formatted = searches.map((item) => ({
      id: item._id.toString(),
      state: item.state,
      district: item.district,
      crop: item.crop,
      soilType: item.soilType,
      season: item.season,
      landAcres: item.landAcres,
      insights: item.insights ?? null,
      createdAt: item.createdAt,
    }));

    return NextResponse.json({ searches: formatted }, { status: 200 });
  } catch (error) {
    console.error("Get searches error:", error);
    return NextResponse.json(
      { error: "Unable to load recent searches right now." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/searches
 * Protected route: saves the farmer's farm details search (and optional insights report) to MongoDB.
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

    const state = typeof body?.state === "string" ? body.state.trim() : "";
    const district = typeof body?.district === "string" ? body.district.trim() : "";
    const crop = typeof body?.crop === "string" ? body.crop.trim() : "";
    const soilType = typeof body?.soilType === "string" ? body.soilType.trim() : "";
    const season = typeof body?.season === "string" ? body.season.trim() : "";
    const landAcres = Number(body?.landAcres);
    let insights = null;
    if (body?.insights && typeof body.insights === "object" && !Array.isArray(body.insights)) {
      try {
        const serialized = JSON.stringify(body.insights);
        if (serialized.length <= 16384) {
          insights = JSON.parse(serialized);
        }
      } catch {
        insights = null;
      }
    }

    if (
      !state ||
      !district ||
      !crop ||
      !soilType ||
      !season ||
      !Number.isFinite(landAcres) ||
      landAcres < 0.1 ||
      landAcres > 10000
    ) {
      return NextResponse.json(
        {
          error:
            "All farm details (state, district, crop, soilType, season, landAcres 0.1-10000) are required.",
        },
        { status: 400 }
      );
    }

    await connectDB();
    const created = await Search.create({
      userId: authUser.userId,
      state,
      district,
      crop,
      soilType,
      season,
      landAcres,
      insights,
    });

    return NextResponse.json(
      {
        search: {
          id: created._id.toString(),
          state: created.state,
          district: created.district,
          crop: created.crop,
          soilType: created.soilType,
          season: created.season,
          landAcres: created.landAcres,
          insights: created.insights ?? null,
          createdAt: created.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Save search error:", error);
    return NextResponse.json(
      { error: "Unable to save your farm search right now." },
      { status: 500 }
    );
  }
}
