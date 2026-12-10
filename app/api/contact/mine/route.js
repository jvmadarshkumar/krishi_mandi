import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { toSafeUserMessageDto } from "@/lib/contact";
import Message from "@/models/Message";

/**
 * GET /api/contact/mine
 * Login required: returns only the authenticated user's last 10 submitted messages
 * so farmers can track ticket status and read admin reply notes safely.
 */
export async function GET() {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    await connectDB();

    const docs = await Message.find({ userId: authUser.userId })
      .sort({ createdAt: -1 })
      .limit(10)
      .select("ticketId type subject status adminNote createdAt resolvedAt")
      .lean();

    return NextResponse.json(
      { messages: docs.map(toSafeUserMessageDto) },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/contact/mine error:", error);
    return NextResponse.json(
      { error: "Unable to load your support requests right now." },
      { status: 500 }
    );
  }
}
