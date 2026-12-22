import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE_NAME } from "@/constants";
import { verifyAdminToken } from "@/lib/jwt";

const PUBLIC_ADMIN_PATHS = new Set(["/admin/login"]);
const PUBLIC_API_ADMIN_PATHS = new Set(["/api/admin/login", "/api/admin/logout"]);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/admin")) {
    if (PUBLIC_ADMIN_PATHS.has(pathname)) {
      const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
      if (token) {
        const verified = await verifyAdminToken(token);
        if (verified) {
          return NextResponse.redirect(new URL("/admin/dashboard", request.url));
        }
      }
      return NextResponse.next();
    }

    const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
    const verified = token ? await verifyAdminToken(token) : null;
    if (!verified) {
      const loginUrl = new URL("/admin/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/admin") && !PUBLIC_API_ADMIN_PATHS.has(pathname)) {
    const token =
      request.cookies.get(ADMIN_COOKIE_NAME)?.value ||
      (request.headers.get("authorization")?.startsWith("Bearer ")
        ? request.headers.get("authorization")!.slice(7).trim()
        : undefined);
    const verified = token ? await verifyAdminToken(token) : null;
    if (!verified) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message: "Authentication required for admin APIs.",
          },
        },
        { status: 401 }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
