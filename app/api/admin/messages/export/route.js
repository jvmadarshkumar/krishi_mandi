import { NextResponse } from "next/server";
import { escapeRegex, formatCsvCell, requireAdmin } from "@/lib/admin";
import { MESSAGE_PRIORITIES, MESSAGE_STATUSES, MESSAGE_TYPES } from "@/lib/contact";
import Message from "@/models/Message";

/**
 * GET /api/admin/messages/export
 * Protected admin endpoint downloading a safe CSV export of contact messages (excludes IP addresses).
 */
export async function GET(request) {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim();
    const status = (searchParams.get("status") || "all").trim();
    const type = (searchParams.get("type") || "all").trim();
    const priority = (searchParams.get("priority") || "all").trim();

    const query = {};
    if (search) {
      const safeRegex = new RegExp(escapeRegex(search), "i");
      query.$or = [
        { ticketId: safeRegex },
        { name: safeRegex },
        { email: safeRegex },
        { subject: safeRegex },
      ];
    }
    if (MESSAGE_STATUSES.includes(status)) query.status = status;
    if (MESSAGE_TYPES.includes(type)) query.type = type;
    if (MESSAGE_PRIORITIES.includes(priority)) query.priority = priority;

    const docs = await Message.find(query)
      .select("-ip -__v")
      .sort({ createdAt: -1 })
      .lean();

    const header = [
      "Ticket ID",
      "Status",
      "Priority",
      "Type",
      "Name",
      "Email",
      "Subject",
      "Message",
      "Admin Note",
      "Page URL",
      "Created At",
      "Resolved At",
    ]
      .map(formatCsvCell)
      .join(",");

    const rows = docs.map((m) =>
      [
        m.ticketId || "",
        m.status || "new",
        m.priority || "normal",
        m.type || "help",
        m.name || "",
        m.email || "",
        m.subject || "",
        m.message || "",
        m.adminNote || "",
        m.pageUrl || "",
        m.createdAt ? new Date(m.createdAt).toISOString() : "",
        m.resolvedAt ? new Date(m.resolvedAt).toISOString() : "",
      ]
        .map(formatCsvCell)
        .join(",")
    );

    const csvContent = `${[header, ...rows].join("\r\n")}\r\n`;

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="krishi-mandi-messages.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/admin/messages/export error:", error);
    return NextResponse.json(
      { error: "Unable to export messages CSV right now." },
      { status: 500 }
    );
  }
}
