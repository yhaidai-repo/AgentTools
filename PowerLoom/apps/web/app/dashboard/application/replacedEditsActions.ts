"use server";

import { dismissReplacedEdits } from "@powerloom/client";
import { revalidatePath } from "next/cache";
import { powerloom } from "@/lib/powerloom";

// "Got it" on the dashboard's line about the edits a deploy replaced; the line goes with the next refresh.
export async function dismissReplacedEditsForm(): Promise<void> {
  await dismissReplacedEdits(powerloom);
  revalidatePath("/dashboard");
}
