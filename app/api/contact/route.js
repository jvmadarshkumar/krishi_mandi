import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getAdminEmailSet, getAuthenticatedUser, getClientIp } from "@/lib/auth";
import {
  checkContactRateLimit,
  generateNextTicketId,
  validateContactSubmission,
} from "@/lib/contact";
import { resolveAppBaseUrl } from "@/lib/google-oauth";
import {
  sendContactAdminNotificationEmail,
  sendContactConfirmationEmail,
} from "@/lib/mailer";
import Message from "@/models/Message";

/**
 * POST /api/contact
 * Public endpoint (works for guests and logged-in users).
 * Validates inputs, strips HTML, discards honeypot spam silently, enforces IP & email rate limits,
 * saves the ticket, and sends confirmation + admin notification emails without failing on SMTP errors.
 */
export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    // 1. Silent honeypot trap: bots that fill the hidden `website` field get a fake OK without saving
    const honeypot = typeof body?.website === "string" ? body.website.trim() : "";
    if (honeypot.length > 0) {
      const year = new Date().getFullYear();
      return NextResponse.json(
        { success: true, ticketId: `KM-${year}-0000` },
        { status: 200 }
      );
    }

    // 2. Validate, trim, and strip HTML from every user-supplied field
    const { errors, hasErrors, data } = validateContactSubmission(body);
    if (hasErrors) {
      const firstError = Object.values(errors)[0] || "Please check your form details.";
      return NextResponse.json({ error: firstError, errors }, { status: 400 });
    }

    await connectDB();

    // 3. Derive logged-in userId strictly from the verified JWT session cookie (never trust client)
    const authUser = await getAuthenticatedUser();
    const ip = getClientIp(request);

    // 4. Enforce spam rate limiting (5 per IP/hour, 3 per email/day)
    const rateCheck = await checkContactRateLimit({ ip, email: data.email });
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: rateCheck.error, reason: rateCheck.reason },
        { status: 429 }
      );
    }

    // 5. Generate readable sequential ticket ID and store sanitized message
    const ticketId = await generateNextTicketId();

    await Message.create({
      userId: authUser?.userId || null,
      name: data.name,
      email: data.email,
      type: data.type,
      subject: data.subject,
      message: data.message,
      pageUrl: data.pageUrl,
      status: "new",
      priority: "normal",
      adminNote: "",
      ticketId,
      ip,
      resolvedAt: null,
    });

    // 6. Send confirmation email to sender & alert every admin in ADMIN_EMAILS (never fail request)
    try {
      const adminEmails = Array.from(getAdminEmailSet());
      const adminUrl = `${resolveAppBaseUrl(request)}/admin`;
      const previewText =
        data.message.length > 200 ? `${data.message.slice(0, 197)}...` : data.message;

      const emailTasks = [
        sendContactConfirmationEmail({
          to: data.email,
          name: data.name,
          ticketId,
          subject: data.subject,
        }),
        ...adminEmails.map((adminEmail) =>
          sendContactAdminNotificationEmail({
            to: adminEmail,
            ticketId,
            type: data.type,
            subject: data.subject,
            senderName: data.name,
            senderEmail: data.email,
            messagePreview: previewText,
            adminUrl,
          })
        ),
      ];

      const results = await Promise.allSettled(emailTasks);
      for (const res of results) {
        if (res.status === "rejected") {
          console.error("Contact email task rejected:", res.reason);
        } else if (res.value && res.value.sent === false) {
          console.warn("Contact email not delivered:", res.value.error);
        }
      }
    } catch (emailErr) {
      console.error("Contact notification dispatch error:", emailErr);
    }

    return NextResponse.json({ success: true, ticketId }, { status: 201 });
  } catch (error) {
    console.error("POST /api/contact error:", error);
    return NextResponse.json(
      { error: "Unable to send your message right now. Please try again." },
      { status: 500 }
    );
  }
}
