"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/models/ActionResult";
import { approveReport, dismissReport, sendReportReply } from "@/lib/problemReportApi";

// The author's decision on a received report, named by the form's `intent`: approve, approve without the reply, dismiss, or
// send the reply of an approved one.
export async function decideReportAction(id: string, _previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await decide(id, form));
}

function decide(id: string, form: FormData): Promise<ActionResult> {
  const intent = form.get("intent");

  if (intent === "dismiss") {
    return dismissReport(id);
  }

  if (intent === "reply") {
    return sendReportReply(id, form);
  }

  return approveReport(id, form, intent !== "approve-quiet");
}

function changed(result: ActionResult): ActionResult {
  revalidatePath("/problem-reports", "layout");

  return result;
}
