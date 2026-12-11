import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import {
  AUTH_COOKIE_NAME,
  getAuthCookieOptions,
  recordLoginLog,
  resolveVerifiedRole,
  signAuthToken,
} from "@/lib/auth";
import {
  exchangeCodeForGoogleTokens,
  fetchGoogleUserInfo,
  getGoogleRedirectUri,
  GOOGLE_STATE_COOKIE,
  resolveAppBaseUrl,
  verifyOAuthState,
} from "@/lib/google-oauth";
import User from "@/models/User";

/**
 * Redirect back to /auth with an error query code and clear the OAuth state cookie.
 */
function redirectAuthError(baseUrl, errorCode) {
  const url = new URL("/auth", baseUrl);
  url.searchParams.set("error", errorCode);
  const response = NextResponse.redirect(url);
  response.cookies.delete(GOOGLE_STATE_COOKIE);
  return response;
}

/**
 * GET /api/auth/google/callback
 * Completes manual Google OAuth 2.0 Authorization Code flow:
 * - Verifies CSRF `state` against httpOnly cookie and clears it.
 * - Exchanges authorization `code` for tokens & fetches Google userinfo.
 * - Enforces verified Google email and checks blocked accounts.
 * - Signs our existing JWT cookie (including `role`) and redirects to `/dashboard`.
 */
export async function GET(request) {
  const cookieStore = await cookies();
  const storedState = cookieStore.get(GOOGLE_STATE_COOKIE)?.value;
  const baseUrl = resolveAppBaseUrl(request);

  try {
    const requestUrl = new URL(request.url);
    const code = requestUrl.searchParams.get("code");
    const returnedState = requestUrl.searchParams.get("state");
    const oauthError = requestUrl.searchParams.get("error");

    // 1. Validate CSRF state strictly against our httpOnly cookie
    if (!returnedState || !storedState || !verifyOAuthState(returnedState, storedState)) {
      return redirectAuthError(baseUrl, "state_mismatch");
    }

    // 2. Handle cancelled consent or missing authorization code
    if (oauthError || !code) {
      return redirectAuthError(baseUrl, "google_failed");
    }

    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return redirectAuthError(baseUrl, "google_failed");
    }

    // 3. Exchange authorization code for tokens and retrieve verified userinfo from Google
    const redirectUri = getGoogleRedirectUri(request);
    const tokens = await exchangeCodeForGoogleTokens({
      code,
      clientId,
      clientSecret,
      redirectUri,
    });

    const profile = await fetchGoogleUserInfo(tokens.access_token);
    if (!profile.email || !profile.emailVerified) {
      return redirectAuthError(baseUrl, "google_failed");
    }

    // 4. Find existing user or create a new passwordless Google user
    await connectDB();
    let user = await User.findOne({ email: profile.email });

    if (user) {
      if (user.isBlocked) {
        return redirectAuthError(baseUrl, "blocked");
      }

      // If credentials user had not verified email yet, clear unverified password hash so
      // an attacker cannot pre-hijack the account before Google ownership is proven
      if (!user.emailVerified) {
        user.emailVerified = true;
        user.passwordHash = undefined;
        user.authProvider = "google";
      }

      // Keep original authProvider ("credentials" stays "credentials") while marking Google linked
      user.googleLinked = true;
      user.role = resolveVerifiedRole(profile.email, user.role);
      if (profile.picture && (!user.avatar || user.authProvider === "google")) {
        user.avatar = profile.picture;
      }
      user.lastLoginAt = new Date();
      user.loginCount = (user.loginCount || 0) + 1;
      await user.save();
    } else {
      user = await User.create({
        name: profile.name,
        email: profile.email,
        avatar: profile.picture || null,
        emailVerified: true,
        authProvider: "google",
        googleLinked: true,
        role: resolveVerifiedRole(profile.email, "farmer"),
        isBlocked: false,
        lastLoginAt: new Date(),
        loginCount: 1,
      });
    }

    await recordLoginLog(request, user._id, "google");

    // 5. Issue our standard httpOnly JWT session cookie and redirect to dashboard
    const sessionToken = signAuthToken({
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role || "farmer",
    });

    const destination = user.role === "admin" ? "/admin" : "/dashboard";
    const response = NextResponse.redirect(new URL(destination, baseUrl));
    response.cookies.set(AUTH_COOKIE_NAME, sessionToken, getAuthCookieOptions());
    response.cookies.delete(GOOGLE_STATE_COOKIE);
    return response;
  } catch (error) {
    // Log only non-sensitive failure summary (never tokens or client secrets)
    console.error("Google OAuth callback error:", error?.message || "OAuth failure");
    return redirectAuthError(baseUrl, "google_failed");
  }
}
