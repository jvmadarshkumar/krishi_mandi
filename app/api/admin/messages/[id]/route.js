import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireAdmin } from "@/lib/admin";
import {
  MESSAGE_PRIORITIES,
  MESSAGE_STATUSES,
  stripHtmlAndTrim,
  toSafeAdminMessageDto,
} from "@/lib/contact";
import Message from "@/models/Message";
import User from "@/models/User";

/**
 * GET /api/admin/messages/[id]
 * Returns the full message plus linked registered user info (when userId exists).
 */
export async function GET(_request, { params }) {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ error: "Invalid message ID." }, { status: 400 });
    }

    const messageDoc = await Message.findById(id).select("-__v").lean();
    if (!messageDoc) {
      return NextResponse.json({ error: "Message not found." }, { status: 404 });
    }

    let senderUser = null;
    if (messageDoc.userId) {
      const userDoc = await User.findById(messageDoc.userId)
        .select("name email authProvider googleLinked createdAt")
        .lean();
      if (userDoc) {
        senderUser = {
          id: userDoc._id.toString(),
          name: userDoc.name || "",
          email: userDoc.email || "",
          provider: userDoc.authProvider || "credentials",
          googleLinked: Boolean(userDoc.googleLinked || userDoc.authProvider === "google"),
          createdAt: userDoc.createdAt || null,
        };
      }
    }

    return NextResponse.json(
      {
        message: toSafeAdminMessageDto(messageDoc, {
          includeIp: true,
          senderUser,
        }),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/admin/messages/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to load message details right now." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/messages/[id]
 * Strictly allows updating `status`, `priority`, and `adminNote` with validation.
 * Automatically sets `resolvedAt` when status transitions to "resolved".
 */
export async function PATCH(request, { params }) {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ error: "Invalid message ID." }, { status: 400 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const existing = await Message.findById(id).lean();
    if (!existing) {
      return NextResponse.json({ error: "Message not found." }, { status: 404 });
    }

    const updates = {};

    if ("status" in body) {
      const nextStatus = typeof body.status === "string" ? body.status.trim() : "";
      if (!MESSAGE_STATUSES.includes(nextStatus)) {
        return NextResponse.json(
          { error: "Status must be one of: new, in-progress, resolved." },
          { status: 400 }
        );
      }
      updates.status = nextStatus;
      updates.resolvedAt =
        nextStatus === "resolved" ? existing.resolvedAt || new Date() : null;
    }

    if ("priority" in body) {
      const nextPriority = typeof body.priority === "string" ? body.priority.trim() : "";
      if (!MESSAGE_PRIORITIES.includes(nextPriority)) {
        return NextResponse.json(
          { error: "Priority must be one of: low, normal, high." },
          { status: 400 }
        );
      }
      updates.priority = nextPriority;
    }

    if ("adminNote" in body) {
      if (typeof body.adminNote !== "string") {
        return NextResponse.json(
          { error: "Admin note must be plain text." },
          { status: 400 }
        );
      }
      const cleanNote = stripHtmlAndTrim(body.adminNote, { preserveNewlines: true });
      if (cleanNote.length > 2000) {
        return NextResponse.json(
          { error: "Admin note cannot exceed 2000 characters." },
          { status: 400 }
        );
      }
      updates.adminNote = cleanNote;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "Provide status, priority, or adminNote to update." },
        { status: 400 }
      );
    }

    const updated = await Message.findByIdAndUpdate(
      id,
      { $set: updates },
      { returnDocument: "after" }
    )
      .select("-__v")
      .lean();

    const newCount = await Message.countDocuments({ status: "new" });

    return NextResponse.json(
      {
        message: toSafeAdminMessageDto(updated, { includeIp: true }),
        newCount,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("PATCH /api/admin/messages/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to update message right now." },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/messages/[id]
 * Permanently deletes a message from the admin inbox.
 */
export async function DELETE(_request, { params }) {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ error: "Invalid message ID." }, { status: 400 });
    }

    const deleted = await Message.findByIdAndDelete(id).lean();
    if (!deleted) {
      return NextResponse.json({ error: "Message not found." }, { status: 404 });
    }

    const newCount = await Message.countDocuments({ status: "new" });
    return NextResponse.json({ deleted: true, id, newCount }, { status: 200 });
  } catch (error) {
    console.error("DELETE /api/admin/messages/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to delete message right now." },
      { status: 500 }
    );
  }
}
