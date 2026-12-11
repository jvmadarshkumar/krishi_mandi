import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import Advisory from "@/models/Advisory";

/**
 * PATCH /api/admin/advisories/[id]
 * Admin-only: toggles active state on an advisory.
 */
export async function PATCH(request, { params }) {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));

    const doc = await Advisory.findById(id);
    if (!doc) {
      return NextResponse.json({ error: "Advisory not found." }, { status: 404 });
    }

    if (typeof body?.active === "boolean") {
      doc.active = body.active;
    }
    await doc.save();

    return NextResponse.json(
      {
        advisory: {
          id: doc._id.toString(),
          title: doc.title,
          message: doc.message,
          severity: doc.severity || "info",
          state: doc.state || "All",
          active: Boolean(doc.active),
          createdBy: doc.createdBy || "",
          createdAt: doc.createdAt,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("PATCH /api/admin/advisories/[id] error:", error);
    return NextResponse.json({ error: "Unable to update advisory." }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/advisories/[id]
 * Admin-only: deletes an advisory.
 */
export async function DELETE(_request, { params }) {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const deleted = await Advisory.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ error: "Advisory not found." }, { status: 404 });
    }
    return NextResponse.json({ deleted: true, id }, { status: 200 });
  } catch (error) {
    console.error("DELETE /api/admin/advisories/[id] error:", error);
    return NextResponse.json({ error: "Unable to delete advisory." }, { status: 500 });
  }
}
