"use server";

import type { UpdateRequestAnswer } from "@powerloom/core";
import { requestUpdate } from "@powerloom/client";
import { powerloom } from "@/lib/powerloom";

// Update in the popup. A server action, so Next refuses a request another site's page sends (its Origin check).
export async function requestUpdateAction(): Promise<UpdateRequestAnswer> {
  return requestUpdate(powerloom);
}
