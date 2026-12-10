import Message, { MessageCounter } from "@/models/Message";

export const MESSAGE_TYPES = ["issue", "help", "feedback", "suggestion"];
export const MESSAGE_STATUSES = ["new", "in-progress", "resolved"];
export const MESSAGE_PRIORITIES = ["low", "normal", "high"];

export const CONTACT_IP_LIMIT_PER_HOUR = 5;
export const CONTACT_EMAIL_LIMIT_PER_DAY = 3;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Strip HTML tags, script/style blocks, and control characters from plain-text inputs.
 * Preserves newlines in multi-line message bodies when `preserveNewlines` is true.
 */
export function stripHtmlAndTrim(rawValue, { preserveNewlines = false } = {}) {
  if (typeof rawValue !== "string") return "";

  let cleaned = rawValue
    // Remove full <script> and <style> blocks first
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    // Remove HTML comments and tags (while leaving math comparisons like "5 < 10" intact)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?[a-zA-Z!/?][^>]*>/g, " ")
    .replace(/<[a-zA-Z/!][^>\n]*/g, " ")
    // Strip non-printable ASCII control characters
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");

  if (preserveNewlines) {
    cleaned = cleaned.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n");
  } else {
    cleaned = cleaned.replace(/\s+/g, " ");
  }

  return cleaned.trim();
}

/**
 * Validate and sanitize an optional attached page URL (only relative paths or http/https URLs).
 */
export function sanitizePageUrl(rawUrl) {
  const cleaned = stripHtmlAndTrim(rawUrl).slice(0, 300);
  if (!cleaned) return "";

  if (cleaned.startsWith("/") && !cleaned.startsWith("//")) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href.slice(0, 300);
    }
  } catch {
    // Ignore malformed or unsafe protocol URLs (e.g. javascript:)
  }

  return "";
}

/**
 * Validate and sanitize the public contact form submission on the server.
 * Returns `{ errors, data }` with clear field-level messages when invalid.
 */
export function validateContactSubmission(rawBody) {
  const errors = {};

  const name = stripHtmlAndTrim(rawBody?.name);
  const email = stripHtmlAndTrim(rawBody?.email).toLowerCase();
  const type = stripHtmlAndTrim(rawBody?.type).toLowerCase();
  const subject = stripHtmlAndTrim(rawBody?.subject);
  const message = stripHtmlAndTrim(rawBody?.message, { preserveNewlines: true });
  const pageUrl = sanitizePageUrl(rawBody?.pageUrl);

  if (name.length < 2 || name.length > 80) {
    errors.name = "Name must be between 2 and 80 characters.";
  }

  if (!email || email.length > 120 || !EMAIL_REGEX.test(email)) {
    errors.email = "Please enter a valid email address.";
  }

  if (!MESSAGE_TYPES.includes(type)) {
    errors.type = "Please choose a valid message type.";
  }

  if (subject.length < 3 || subject.length > 120) {
    errors.subject = "Subject must be between 3 and 120 characters.";
  }

  if (message.length < 10 || message.length > 2000) {
    errors.message = "Message must be between 10 and 2000 characters.";
  }

  return {
    errors,
    hasErrors: Object.keys(errors).length > 0,
    data: {
      name,
      email,
      type,
      subject,
      message,
      pageUrl,
    },
  };
}

/**
 * Atomically generate a sequential readable ticket ID like `KM-2026-0001`.
 */
export async function generateNextTicketId() {
  const year = new Date().getFullYear();
  const counterId = `ticket-${year}`;

  const counter = await MessageCounter.findOneAndUpdate(
    { _id: counterId },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" }
  ).lean();

  const seqNumber = Math.max(1, Number(counter?.seq || 1));
  const padded = String(seqNumber).padStart(4, "0");
  return `KM-${year}-${padded}`;
}

/**
 * Enforce spam rate limits: max 5 messages per IP/hour and max 3 per email/day.
 */
export async function checkContactRateLimit({ ip, email }) {
  const now = Date.now();
  const oneHourAgo = new Date(now - 60 * 60 * 1000);
  const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000);

  const [ipCount, emailCount] = await Promise.all([
    Message.countDocuments({ ip, createdAt: { $gte: oneHourAgo } }),
    Message.countDocuments({ email, createdAt: { $gte: oneDayAgo } }),
  ]);

  if (ipCount >= CONTACT_IP_LIMIT_PER_HOUR) {
    return {
      allowed: false,
      reason: "ip_hourly_limit",
      error: "Too many messages sent recently. Please wait an hour and try again.",
    };
  }

  if (emailCount >= CONTACT_EMAIL_LIMIT_PER_DAY) {
    return {
      allowed: false,
      reason: "email_daily_limit",
      error: "You have reached the daily limit of 3 messages for this email. Please try again tomorrow.",
    };
  }

  return { allowed: true };
}

/**
 * Map a Message document into a safe DTO for the logged-in user's `/api/contact/mine` endpoint.
 */
export function toSafeUserMessageDto(doc) {
  return {
    id: doc._id.toString(),
    ticketId: doc.ticketId,
    type: doc.type,
    subject: doc.subject,
    status: doc.status,
    adminNote: doc.adminNote || "",
    createdAt: doc.createdAt || null,
    resolvedAt: doc.resolvedAt || null,
  };
}

/**
 * Map a Message document into a safe DTO for Admin Inbox responses.
 * Excludes IP address unless explicitly requested for the details drawer.
 */
export function toSafeAdminMessageDto(doc, { includeIp = false, senderUser = null } = {}) {
  const dto = {
    id: doc._id.toString(),
    userId: doc.userId ? doc.userId.toString() : null,
    ticketId: doc.ticketId,
    name: doc.name || "",
    email: doc.email || "",
    type: doc.type || "help",
    subject: doc.subject || "",
    message: doc.message || "",
    pageUrl: doc.pageUrl || "",
    status: doc.status || "new",
    priority: doc.priority || "normal",
    adminNote: doc.adminNote || "",
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
    resolvedAt: doc.resolvedAt || null,
  };

  if (includeIp) {
    dto.ip = doc.ip || "unknown";
  }

  if (senderUser) {
    dto.senderUser = senderUser;
  }

  return dto;
}
