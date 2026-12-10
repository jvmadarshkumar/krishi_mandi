import { NextResponse } from "next/server";
import { escapeRegex, requireAdmin } from "@/lib/admin";
import {
  MESSAGE_PRIORITIES,
  MESSAGE_STATUSES,
  MESSAGE_TYPES,
  toSafeAdminMessageDto,
} from "@/lib/contact";
import Message from "@/models/Message";

const SORT_OPTIONS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  updated: { updatedAt: -1, createdAt: -1 },
};

/**
 * GET /api/admin/messages?page&limit&search&status&type&priority&sort
 * Protected admin endpoint returning paginated contact/support messages
 * plus the live count of unread ("new") messages. Never includes IP addresses.
 */
export async function GET(request) {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "10", 10) || 10));
    const search = (searchParams.get("search") || "").trim();
    const status = (searchParams.get("status") || "all").trim();
    const type = (searchParams.get("type") || "all").trim();
    const priority = (searchParams.get("priority") || "all").trim();
    const sortKey = (searchParams.get("sort") || "newest").trim();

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

    if (MESSAGE_STATUSES.includes(status)) {
      query.status = status;
    }

    if (MESSAGE_TYPES.includes(type)) {
      query.type = type;
    }

    if (MESSAGE_PRIORITIES.includes(priority)) {
      query.priority = priority;
    }

    let total = 0;
    let messageDocs = [];
    let newCount = 0;

    if (sortKey === "priority") {
      // Rank priorities explicitly: high (3) > normal (2) > low (1), then newest
      const [countRes, aggDocs, unreadCount] = await Promise.all([
        Message.countDocuments(query),
        Message.aggregate([
          { $match: query },
          {
            $addFields: {
              priorityRank: {
                $switch: {
                  branches: [
                    { case: { $eq: ["$priority", "high"] }, then: 3 },
                    { case: { $eq: ["$priority", "normal"] }, then: 2 },
                  ],
                  default: 1,
                },
              },
            },
          },
          { $sort: { priorityRank: -1, createdAt: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: { ip: 0, __v: 0, priorityRank: 0 } },
        ]),
        Message.countDocuments({ status: "new" }),
      ]);
      total = countRes;
      messageDocs = aggDocs;
      newCount = unreadCount;
    } else {
      const sortSpec = SORT_OPTIONS[sortKey] || SORT_OPTIONS.newest;
      const [countRes, docs, unreadCount] = await Promise.all([
        Message.countDocuments(query),
        Message.find(query)
          .select("-ip -__v")
          .sort(sortSpec)
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Message.countDocuments({ status: "new" }),
      ]);
      total = countRes;
      messageDocs = docs;
      newCount = unreadCount;
    }

    const messages = messageDocs.map((doc) =>
      toSafeAdminMessageDto(doc, { includeIp: false })
    );

    return NextResponse.json(
      {
        messages,
        newCount,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/admin/messages error:", error);
    return NextResponse.json(
      { error: "Unable to load messages right now." },
      { status: 500 }
    );
  }
}
