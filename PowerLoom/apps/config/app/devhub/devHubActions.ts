"use server";

import { problemDetail } from "@powerloom/client";
import { requireVault } from "@/lib/currentVault";
import { powerloom } from "@/lib/powerloom";
import type { DashboardLink } from "@/models/DashboardLink";

// The link carries the dashboard's login token: PowerLoom hands it out on a POST only (its reads are open), per click,
// and it is opened at once, never kept.
export async function openDashboardAction(project: string): Promise<DashboardLink> {
  const answer = await powerloom.POST("/api/vaults/{vault}/devhub/dashboard", { params: { path: { vault: await requireVault() } }, body: { project } });

  if (answer.data) {
    return { url: answer.data.url };
  }

  return { message: problemDetail(answer.error, answer.response) };
}
