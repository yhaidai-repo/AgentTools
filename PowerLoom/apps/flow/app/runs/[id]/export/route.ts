import { runExportResponse } from "@powerloom/ui/server";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { getUsageStore } from "@/lib/usage";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return runExportResponse(getDb(), getUsageStore(), await currentVault(), Number((await params).id));
}
