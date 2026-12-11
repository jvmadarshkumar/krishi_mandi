import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { formatSafeUser, getAuthenticatedUser } from "@/lib/auth";
import User from "@/models/User";

const MAX_WATCHLIST_ITEMS = 8;

/**
 * GET /api/profile
 * Protected route: returns the logged-in user's profile, saved farmProfile, and crop watchlist.
 */
export async function GET() {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    await connectDB();
    const user = await User.findById(authUser.userId);
    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }
    return NextResponse.json({ user: formatSafeUser(user) }, { status: 200 });
  } catch (error) {
    console.error("GET /api/profile error:", error);
    return NextResponse.json({ error: "Unable to load profile." }, { status: 500 });
  }
}

/**
 * PATCH /api/profile
 * Protected route: updates display name, saved farmProfile, and/or crop watchlist.
 */
export async function PATCH(request) {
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

    await connectDB();
    const user = await User.findById(authUser.userId);
    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    if (typeof body?.name === "string") {
      const cleanName = body.name.trim();
      if (cleanName.length < 2 || cleanName.length > 80) {
        return NextResponse.json(
          { error: "Name must be between 2 and 80 characters." },
          { status: 400 }
        );
      }
      user.name = cleanName;
    }

    if (body?.farmProfile && typeof body.farmProfile === "object") {
      const fp = body.farmProfile;
      user.farmProfile = {
        state: String(fp.state || "").trim().slice(0, 60),
        district: String(fp.district || "").trim().slice(0, 60),
        crop: String(fp.crop || "").trim().slice(0, 60),
        soilType: String(fp.soilType || "").trim().slice(0, 40),
        season: String(fp.season || "").trim().slice(0, 40),
        landAcres: String(fp.landAcres || "").trim().slice(0, 20),
      };
    }

    if (Array.isArray(body?.watchlist)) {
      const deduped = [];
      const seen = new Set();
      for (const item of body.watchlist) {
        const crop = String(item?.crop || "").trim();
        const state = String(item?.state || "").trim();
        const district = String(item?.district || "").trim();
        if (!crop || !state || !district) continue;
        const key = `${crop.toLowerCase()}|${state.toLowerCase()}|${district.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push({ crop, state, district });
        if (deduped.length >= MAX_WATCHLIST_ITEMS) break;
      }
      user.watchlist = deduped;
    }

    await user.save();
    return NextResponse.json({ user: formatSafeUser(user) }, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/profile error:", error);
    return NextResponse.json({ error: "Unable to update profile." }, { status: 500 });
  }
}
