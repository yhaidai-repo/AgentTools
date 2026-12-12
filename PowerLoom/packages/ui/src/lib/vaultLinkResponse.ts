import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_MAX_AGE_SECONDS, VAULT_COOKIE } from "./vaultCookie";
import { vaultLinkTarget } from "./vaultLinkTarget";

// The answer to a page link with `?vault=`: select that vault (when the install has it) and open the same page without the
// parameter. The Location is a path, so it can only stay on this origin.
export function vaultLinkResponse(request: NextRequest, knownVaults: string[]): NextResponse {
  const target = vaultLinkTarget(request.nextUrl.pathname, request.nextUrl.searchParams, knownVaults);
  const response = new NextResponse(null, { status: 307, headers: { Location: target.path } });

  if (target.vault) {
    response.cookies.set(VAULT_COOKIE, target.vault, { path: "/", maxAge: COOKIE_MAX_AGE_SECONDS, sameSite: "lax" });
  }

  return response;
}
