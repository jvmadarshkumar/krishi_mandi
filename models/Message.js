import mongoose from "mongoose";

/**
 * Atomic yearly counter used to assign sequential, human-readable ticket IDs
 * such as `KM-2026-0001` or `KM-2026-0042`.
 */
const MessageCounterSchema = new mongoose.Schema({
  _id: {
    type: String,
    required: true,
  },
  seq: {
    type: Number,
    default: 0,
  },
});

/**
 * Message model: stores support, feedback, issue reports, and suggestions
 * submitted from the public /contact page and managed in the /admin inbox.
 */
const MessageSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      lowercase: true,
      trim: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["issue", "help", "feedback", "suggestion"],
      required: [true, "Message type is required"],
    },
    subject: {
      type: String,
      required: [true, "Subject is required"],
      trim: true,
      minlength: 3,
      maxlength: 120,
    },
    message: {
      type: String,
      required: [true, "Message is required"],
      trim: true,
      minlength: 10,
      maxlength: 2000,
    },
    pageUrl: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },
    status: {
      type: String,
      enum: ["new", "in-progress", "resolved"],
      default: "new",
    },
    priority: {
      type: String,
      enum: ["low", "normal", "high"],
      default: "normal",
    },
    adminNote: {
      type: String,
      default: "",
      trim: true,
      maxlength: 2000,
    },
    ticketId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    ip: {
      type: String,
      default: "unknown",
      trim: true,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Required indexes for fast admin filtering, sorting, and rate-limit checks
MessageSchema.index({ status: 1 });
MessageSchema.index({ createdAt: -1 });
MessageSchema.index({ userId: 1, createdAt: -1 });
MessageSchema.index({ ip: 1, createdAt: -1 });
MessageSchema.index({ email: 1, createdAt: -1 });

export const MessageCounter =
  mongoose.models.MessageCounter || mongoose.model("MessageCounter", MessageCounterSchema);

export const Message =
  mongoose.models.Message || mongoose.model("Message", MessageSchema);

export default Message;
