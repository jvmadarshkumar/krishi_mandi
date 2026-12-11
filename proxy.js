import { NextResponse } from "next/server";
import { jwtVerify } from "jose";

const AUTH_COOKIE_NAME = "krishi_mandi_token";
const PROTECTED_PREFIXES = ["/dashboard", "/trends", "/insights", "/planner", "/profile"];
// Public routes explicitly NOT protected by proxy (guests and signed-in users may access freely)
const PUBLIC_ROUTES = ["/", "/overview", "/mandis", "/contact", "/api/contact", "/api/mandis", "/auth", "/verify-email", "/forgot-password"];

/**
 * Verify a JWT string using `jose` and return `{ valid, role, userId }`
 * (works in both Edge and Node.js runtimes).
 */
async function readTokenSession(token) {
  const secret = process.env.JWT_SECRET;
  if (!token || !secret) return { valid: false, role: null, userId: null };

  try {
    const encodedSecret = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, encodedSecret);
    return {
      valid: true,
      role: typeof payload?.role === "string" ? payload.role : "farmer",
      userId: typeof payload?.userId === "string" ? payload.userId : null,
    };
  } catch {
    return { valid: false, role: null, userId: null };
  }
}

/**
 * Next.js 16 Proxy convention (replaces deprecated `middleware.js`).
 * - Verifies session token and reads user role from payload.
 * - Enforces role === "admin" for /admin and /api/admin/* (redirects to /dashboard or returns 403 JSON).
 * - Protects /dashboard, /trends, /insights, /planner (redirects unauthenticated requests to /auth).
 */
export async function proxy(request) {
  const { pathname } = request.nextUrl;
  const isExplicitPublicRoute = PUBLIC_ROUTES.some(
    (route) => pathname === route || pathname === `${route}/`
  );
  if (isExplicitPublicRoute) {
    return NextResponse.next();
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = await readTokenSession(token);
  const isAuthenticated = session.valid;

  const isAdminApiRoute = pathname === "/api/admin" || pathname.startsWith("/api/admin/");
  const isAdminPageRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isProtectedRoute = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  // 1. Admin API routes strictly require valid token with role "admin" -> 403 JSON
  if (isAdminApiRoute) {
    if (!isAuthenticated || session.role !== "admin") {
      return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    }
  }

  // 2. Admin UI route strictly requires valid token with role "admin"
  if (isAdminPageRoute) {
    if (!isAuthenticated) {
      const authUrl = new URL("/auth", request.url);
      const response = NextResponse.redirect(authUrl);
      if (token) {
        response.cookies.delete(AUTH_COOKIE_NAME);
      }
      return response;
    }
    if (session.role !== "admin") {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  // 3. Block unauthenticated access to protected farmer routes
  if (isProtectedRoute && !isAuthenticated) {
    const authUrl = new URL("/auth", request.url);
    const response = NextResponse.redirect(authUrl);
    if (token) {
      response.cookies.delete(AUTH_COOKIE_NAME);
    }
    return response;
  }

  // 4. Forward verified role metadata cleanly to downstream Server Components / routes
  const requestHeaders = new Headers(request.headers);
  if (isAuthenticated && session.role) {
    requestHeaders.set("x-user-role", session.role);
  } else {
    requestHeaders.delete("x-user-role");
  }

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/trends/:path*",
    "/insights/:path*",
    "/planner/:path*",
    "/profile/:path*",
    "/admin/:path*",
    "/api/admin/:path*",
  ],
};
