import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import Advisory from "@/models/Advisory";

function formatAdvisory(doc) {
  return {
    id: doc._id.toString(),
    title: doc.title,
    message: doc.message,
    severity: doc.severity || "info",
    state: doc.state || "All",
    active: Boolean(doc.active),
    createdBy: doc.createdBy || "",
    createdAt: doc.createdAt,
  };
}

/**
 * GET /api/admin/advisories
 * Admin-only: lists all advisories (active and paused).
 */
export async function GET() {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const docs = await Advisory.find({}).sort({ createdAt: -1 }).limit(50).lean();
    return NextResponse.json({ advisories: docs.map(formatAdvisory) }, { status: 200 });
  } catch (error) {
    console.error("GET /api/admin/advisories error:", error);
    return NextResponse.json({ error: "Unable to load advisories." }, { status: 500 });
  }
}

/**
 * POST /api/admin/advisories
 * Admin-only: creates a new live advisory banner for farmers.
 */
export async function POST(request) {
  const { adminUser, errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const severity = ["info", "warning", "urgent"].includes(body?.severity)
      ? body.severity
      : "info";
    const state = typeof body?.state === "string" && body.state.trim() ? body.state.trim() : "All";

    if (title.length < 3 || title.length > 120) {
      return NextResponse.json(
        { error: "Title must be between 3 and 120 characters." },
        { status: 400 }
      );
    }

    if (message.length < 5 || message.length > 500) {
      return NextResponse.json(
        { error: "Message must be between 5 and 500 characters." },
        { status: 400 }
      );
    }

    const created = await Advisory.create({
      title,
      message,
      severity,
      state,
      active: true,
      createdBy: adminUser.email,
    });

    return NextResponse.json({ advisory: formatAdvisory(created) }, { status: 201 });
  } catch (error) {
    console.error("POST /api/admin/advisories error:", error);
    return NextResponse.json({ error: "Unable to publish advisory." }, { status: 500 });
  }
}
