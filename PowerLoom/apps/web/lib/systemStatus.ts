import type { components } from "@powerloom/client";
import { powerloom } from "./powerloom";

export type SystemStatus = components["schemas"]["SystemStatus"];
export type StateLevel = components["schemas"]["StateLevel"];
export type Attention = components["schemas"]["Attention"];

// PowerLoom's view of the running system (the dashboard's Application tab) for the selected vault: the vault's own tasks,
// connections and schedules next to what belongs to PowerLoom as a whole. Null when PowerLoom itself doesn't answer: the
// page shows that instead of failing.
export async function loadSystemStatus(vault: string): Promise<SystemStatus | null> {
  try {
    const { data } = await powerloom.GET("/api/status", { params: { query: { vault } } });

    return data ?? null;
  } catch {
    return null;
  }
}
