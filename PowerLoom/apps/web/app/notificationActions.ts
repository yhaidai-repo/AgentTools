"use server";

import { dismissNotification } from "@powerloom/client";
import { powerloom } from "@/lib/powerloom";

// Dismiss on the mail card. A server action, so Next refuses a request another site's page sends (its Origin check).
export async function dismissNotificationAction(id: number): Promise<void> {
  await dismissNotification(powerloom, id);
}
