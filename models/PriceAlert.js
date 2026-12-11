import mongoose from "mongoose";

/**
 * PriceAlert model: stores target mandi price alerts for registered farmers.
 */
const PriceAlertSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
  },
  name: {
    type: String,
    default: "Farmer",
    trim: true,
  },
  crop: {
    type: String,
    required: true,
    trim: true,
  },
  state: {
    type: String,
    required: true,
    trim: true,
  },
  district: {
    type: String,
    required: true,
    trim: true,
  },
  condition: {
    type: String,
    enum: ["above", "below"],
    default: "above",
  },
  targetPrice: {
    type: Number,
    required: true,
    min: 1,
  },
  isActive: {
    type: Boolean,
    default: true,
    index: true,
  },
  lastCheckedAt: {
    type: Date,
    default: null,
  },
  triggeredAt: {
    type: Date,
    default: null,
  },
  lastTriggeredPrice: {
    type: Number,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

export default mongoose.models.PriceAlert || mongoose.model("PriceAlert", PriceAlertSchema);
