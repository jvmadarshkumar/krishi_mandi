import mongoose from "mongoose";

/**
 * Advisory model: admin-published announcements (MSP windows, weather alerts, mandi advisories)
 * displayed on the farmer dashboard.
 */
const AdvisorySchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },
  message: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500,
  },
  severity: {
    type: String,
    enum: ["info", "warning", "urgent"],
    default: "info",
  },
  state: {
    type: String,
    default: "All",
    trim: true,
  },
  active: {
    type: Boolean,
    default: true,
    index: true,
  },
  createdBy: {
    type: String,
    default: "",
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

export default mongoose.models.Advisory || mongoose.model("Advisory", AdvisorySchema);
