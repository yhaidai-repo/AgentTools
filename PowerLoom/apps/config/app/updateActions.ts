"use server";

import type { UpdateRequestAnswer, UpdateStatus } from "@powerloom/core";
import { dismissReplacedEdits, requestUpdate } from "@powerloom/client";
import { powerloom } from "@/lib/powerloom";

// Update in the popup. A server action, so Next refuses a request another site's page sends (its Origin check).
export async function requestUpdateAction(install: string[]): Promise<UpdateRequestAnswer> {
  return requestUpdate(powerloom, install);
}

// "Got it" on the edits a deploy replaced.
export async function dismissReplacedEditsAction(): Promise<UpdateStatus | null> {
  return dismissReplacedEdits(powerloom);
}
