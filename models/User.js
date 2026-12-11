import mongoose from "mongoose";

/**
 * User model: stores registered farmers' credentials, verification state, role, and login metadata.
 */
const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Name is required"],
    trim: true,
  },
  email: {
    type: String,
    required: [true, "Email is required"],
    unique: true,
    lowercase: true,
    trim: true,
  },
  passwordHash: {
    type: String,
    required: false,
    default: null,
  },
  avatar: {
    type: String,
    default: null,
  },
  emailVerified: {
    type: Boolean,
    default: false,
  },
  authProvider: {
    type: String,
    enum: ["credentials", "google"],
    default: "credentials",
  },
  googleLinked: {
    type: Boolean,
    default: false,
  },
  role: {
    type: String,
    enum: ["farmer", "admin"],
    default: "farmer",
  },
  isBlocked: {
    type: Boolean,
    default: false,
  },
  lastLoginAt: {
    type: Date,
    default: null,
  },
  loginCount: {
    type: Number,
    default: 0,
  },
  farmProfile: {
    state: { type: String, default: "" },
    district: { type: String, default: "" },
    crop: { type: String, default: "" },
    soilType: { type: String, default: "" },
    season: { type: String, default: "" },
    landAcres: { type: String, default: "" },
  },
  watchlist: {
    type: [
      {
        crop: { type: String, required: true, trim: true },
        state: { type: String, required: true, trim: true },
        district: { type: String, required: true, trim: true },
      },
    ],
    default: [],
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

export default mongoose.models.User || mongoose.model("User", UserSchema);
