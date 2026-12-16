import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_MAX_AGE_SECONDS, VAULT_COOKIE } from "./vaultCookie";
import { vaultLinkTarget } from "./vaultLinkTarget";

// The answer to a page link with `?vault=`: select that vault (when the install has it) and open the same page without the
// parameter. Next refuses a relative Location from a proxy, so it gets a full address on the request's own origin and sends
// the browser the path alone: that origin is the server's inside the container, not the published one.
export function vaultLinkResponse(request: NextRequest, knownVaults: string[]): NextResponse {
  const target = vaultLinkTarget(request.nextUrl.pathname, request.nextUrl.searchParams, knownVaults);
  const response = NextResponse.redirect(new URL(target.path, request.url), 307);

  if (target.vault) {
    response.cookies.set(VAULT_COOKIE, target.vault, { path: "/", maxAge: COOKIE_MAX_AGE_SECONDS, sameSite: "lax" });
  }

  return response;
}
