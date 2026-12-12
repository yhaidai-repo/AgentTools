import { runningRunsResponse } from "@powerloom/ui/server";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";

export async function GET() {
  return runningRunsResponse(getDb(), await currentVault());
}
