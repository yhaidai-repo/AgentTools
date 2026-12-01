import type { AdminMailNotices } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";

// The mails from the admin address the vault has not dismissed: what the corner card of every app shows. Null while PowerLoom isn't reachable.
export async function loadNotifications(powerloom: PowerLoomClient, vault: string): Promise<AdminMailNotices | null> {
  try {
    const { data } = await powerloom.GET("/api/notifications", { params: { query: { vault } }, cache: "no-store" });

    return data ?? null;
  } catch {
    return null;
  }
}

// Dismiss on the card. False when PowerLoom can't be reached or has no such notification.
export async function dismissNotification(powerloom: PowerLoomClient, id: number): Promise<boolean> {
  try {
    const { response } = await powerloom.POST("/api/notifications/{id}/dismiss", { params: { path: { id } } });

    return response.ok;
  } catch {
    return false;
  }
}
