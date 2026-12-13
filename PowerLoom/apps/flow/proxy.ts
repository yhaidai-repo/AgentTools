import { readVaults } from "@powerloom/core";
import { vaultLinkResponse } from "@powerloom/ui/vault-link";
import type { NextRequest } from "next/server";
import { getDb } from "@/lib/db";

// A page link with `?vault=<name>` (the ones the MCP tools give) opens in that vault: the cookie is set and the page reopens without it.
export async function proxy(request: NextRequest) {
  const vaults = (await readVaults(getDb())).map((vault) => vault.name);

  return vaultLinkResponse(request, vaults);
}

export const config = {
  matcher: [{ source: "/((?!api/|_next/|.*\\..*).*)", has: [{ type: "query", key: "vault" }] }],
};
