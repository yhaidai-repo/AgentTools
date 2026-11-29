import { NextResponse, type NextRequest } from "next/server";
import { configUrl } from "@/lib/configUrl";
import { hostnameOfHostHeader, notInstalledHref, withBrowserHost } from "@powerloom/ui";

export const dynamic = "force-dynamic";

type Params = Promise<{ path?: string[] }>;

// Settings moved to the Configuration app (user decision 2026-11-08): the old address, with any sub-path and query
// (a bookmarked tab, the Google sign-in's return), lands on the same page there. Without the Configuration app (it is
// chosen at installation) there is nowhere to redirect: the not-installed page says so and shows the install command.
export async function GET(request: NextRequest, { params }: { params: Params }) {
  if (!configUrl()) {
    return notInstalledRedirect();
  }

  const { path = [] } = await params;
  const rest = path.map(encodeURIComponent).join("/");

  const target = `${configUrl()}/settings${rest ? `/${rest}` : ""}${request.nextUrl.search}`;

  return NextResponse.redirect(withBrowserHost(target, hostnameOfHostHeader(request.headers.get("host"))));
}

// A relative Location keeps the browser on the host it came from: Next's request URL names 127.0.0.1 as localhost, where
// the vault cookie isn't.
function notInstalledRedirect(): NextResponse {
  return new NextResponse(null, { status: 307, headers: { location: notInstalledHref("config") } });
}
