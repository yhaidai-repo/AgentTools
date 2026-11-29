"use server";

import { requestUpdate } from "@/lib/update";
import type { UpdateRequestAnswer } from "@/models/UpdateRequestAnswer";

// Update in the popup. A server action, so Next refuses a request another site's page sends (its Origin check).
export async function requestUpdateAction(): Promise<UpdateRequestAnswer> {
  const { result, status } = await requestUpdate();

  return { ...result, status };
}
