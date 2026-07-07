import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from 'next/server';
import { isAdminUserId } from "@/lib/auth/admin";

const isSignInOrUpRoute = createRouteMatcher([
    "/sign-in(.*)",
    "/sign-up(.*)",
]);

// Admin-only routes. Require auth AND membership in the ADMIN_USER_IDS
// allowlist. Checked before the generic protected-route logic below.
const isAdminRoute = createRouteMatcher([
    "/admin(.*)",
    "/api/admin(.*)",
]);

const isProtectedRoute = createRouteMatcher([
    "/dashboard(.*)",
    "/cases(.*)",
    "/sessions(.*)",
    "/billing(.*)",
    "/settings(.*)",
    "/evaluations(.*)",
    "/accept-terms(.*)",
    "/api/sessions(.*)",
    "/api/stripe(.*)",
    "/api/users(.*)",
    "/api/feedback(.*)",
]);

function middleware(req: NextRequest) {
    return clerkMiddleware(async (auth, req) => {
      const { origin } = req.nextUrl;

      // Signed-in users hitting sign-in/up → redirect to dashboard
      if (isSignInOrUpRoute(req)) {
        const userAuth = await auth();
        if (userAuth.userId) {
          const plan = req.nextUrl.searchParams.get("plan");
          const target = new URL("/dashboard", origin);
          if (plan) target.searchParams.set("plan", plan);
          return NextResponse.redirect(target);
        }
        return NextResponse.next();
      }

      // Admin routes — require auth AND allowlist membership.
      // Non-admins are sent to /dashboard (don't reveal the area exists);
      // signed-out users to /sign-in.
      if (isAdminRoute(req)) {
        const userAuth = await auth();
        if (!userAuth.userId) {
          return NextResponse.redirect(new URL("/sign-in", origin));
        }
        if (!isAdminUserId(userAuth.userId)) {
          return NextResponse.redirect(new URL("/dashboard", origin));
        }
        return NextResponse.next();
      }

      // Protected routes — require auth
      if (isProtectedRoute(req)) {
        const userAuth = await auth();
        if (!userAuth.userId) {
          return NextResponse.redirect(new URL("/sign-up", origin));
        }
      }

      return NextResponse.next();
    })(req, {} as any);
}

export default middleware;

export const config = {
  matcher: [
    // Only run middleware on auth pages and protected routes
    "/sign-in/:path*",
    "/sign-up/:path*",
    "/admin/:path*",
    "/api/admin/:path*",
    "/dashboard/:path*",
    "/cases/:path*",
    "/sessions/:path*",
    "/billing/:path*",
    "/settings/:path*",
    "/evaluations/:path*",
    "/accept-terms/:path*",
    "/api/sessions/:path*",
    "/api/stripe/:path*",
    "/api/users/:path*",
    "/api/feedback/:path*",
  ],
};
