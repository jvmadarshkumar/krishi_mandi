/**
 * Create or promote a verified admin user in MongoDB with a bcrypt-hashed password.
 *
 * Usage:
 *   node scripts/seed-admin.js --email admin@example.com --password your-password --name "Admin"
 * Or via environment variables:
 *   ADMIN_SEED_EMAIL / ADMIN_EMAILS, ADMIN_SEED_PASSWORD, ADMIN_SEED_NAME
 */

const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const eqIdx = token.indexOf("=");
    if (eqIdx > 2) {
      args[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
      args[token.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

async function main() {
  loadEnvLocal();
  const args = parseArgs(process.argv.slice(2));

  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error("ERROR: MONGODB_URI is not set in environment or .env.local.");
    process.exit(1);
  }

  const fallbackAdminEmail = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((item) => item.trim())
    .find(Boolean);

  const email = String(args.email || process.env.ADMIN_SEED_EMAIL || fallbackAdminEmail || "")
    .trim()
    .toLowerCase();
  const password = String(args.password || process.env.ADMIN_SEED_PASSWORD || "");
  const explicitName = args.name || process.env.ADMIN_SEED_NAME || "";
  const name = String(explicitName || "Admin").trim();

  if (!email || !EMAIL_REGEX.test(email)) {
    console.error("ERROR: Provide a valid admin email via --email, ADMIN_SEED_EMAIL, or ADMIN_EMAILS.");
    process.exit(1);
  }

  if (password.length < 6) {
    console.error("ERROR: Provide a password of at least 6 characters via --password or ADMIN_SEED_PASSWORD.");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  const usersCollection = mongoose.connection.collection("users");
  const passwordHash = await bcrypt.hash(password, 10);

  const existing = await usersCollection.findOne({ email });
  if (existing) {
    const updateFields = {
      passwordHash,
      emailVerified: true,
      role: "admin",
      isBlocked: false,
      authProvider: existing.authProvider || "credentials",
    };
    if (explicitName) {
      updateFields.name = name;
    }
    await usersCollection.updateOne({ _id: existing._id }, { $set: updateFields });
    console.log(`Updated existing user as verified admin: ${email}`);
  } else {
    await usersCollection.insertOne({
      name,
      email,
      passwordHash,
      avatar: null,
      emailVerified: true,
      authProvider: "credentials",
      googleLinked: false,
      role: "admin",
      isBlocked: false,
      lastLoginAt: null,
      loginCount: 0,
      createdAt: new Date(),
    });
    console.log(`Created new verified admin user: ${email}`);
  }

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Admin seed failed:", error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
