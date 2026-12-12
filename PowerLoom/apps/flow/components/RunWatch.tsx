import { loadRunningRunIds } from "@powerloom/core";
import { RunWatchClient } from "@powerloom/ui";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";

export async function RunWatch() {
  const vault = await currentVault();

  return vault ? <RunWatchClient drawnWith={await loadRunningRunIds(getDb(), vault)} /> : null;
}
