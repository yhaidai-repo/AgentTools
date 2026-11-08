import { NextResponse, type NextRequest } from "next/server";
import { configUrl } from "@/lib/configUrl";
import { configurationNotInstalledPage } from "@/lib/configurationNotInstalled";

export const dynamic = "force-dynamic";

type Params = Promise<{ path?: string[] }>;

// Settings moved to the Configuration app (user decision 2026-11-08): the old address, with any sub-path and query
// (a bookmarked tab, the Google sign-in's return), lands on the same page there. Without the Configuration app (it is
// chosen at installation) there is nowhere to redirect: a short note says so.
export async function GET(request: NextRequest, { params }: { params: Params }) {
  if (!configUrl()) {
    return configurationNotInstalledPage();
  }

  const { path = [] } = await params;
  const rest = path.map(encodeURIComponent).join("/");

  return NextResponse.redirect(`${configUrl()}/settings${rest ? `/${rest}` : ""}${request.nextUrl.search}`);
}
