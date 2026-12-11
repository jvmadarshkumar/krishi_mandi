import { NextResponse } from "next/server";
import { fetchRoadRoute } from "@/lib/mandi-geo";

/**
 * GET /api/mandis/route?fromLat=&fromLng=&toLat=&toLng=
 * Public route: fetches driving route geometry, distance, ETA, and turn-by-turn steps via OSRM.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  try {
    const fromLat = Number(searchParams.get("fromLat"));
    const fromLng = Number(searchParams.get("fromLng"));
    const toLat = Number(searchParams.get("toLat"));
    const toLng = Number(searchParams.get("toLng"));

    if (
      !Number.isFinite(fromLat) ||
      !Number.isFinite(fromLng) ||
      !Number.isFinite(toLat) ||
      !Number.isFinite(toLng)
    ) {
      return NextResponse.json(
        { error: "Valid fromLat, fromLng, toLat, and toLng query parameters are required." },
        { status: 400 }
      );
    }

    const route = await fetchRoadRoute({ fromLat, fromLng, toLat, toLng });
    return NextResponse.json(route, { status: 200 });
  } catch (error) {
    console.error("Mandi route API error:", error);
    return NextResponse.json(
      { error: "Unable to calculate route right now." },
      { status: 500 }
    );
  }
}
