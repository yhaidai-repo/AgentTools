"use server";

import { discardAllDeadLettersAction, discardDeadLetterAction, replayDeadLetterAction } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { runWebAction } from "@/lib/actionContext";
import type { ActionResult } from "@/models/ActionResult";
import { deadLetterCountText } from "./deadLetterCount";

// A dead letter put back on its queue, or dropped for good; refresh the dashboard's queue and health counts.
export async function replayDeadLetter(id: string): Promise<ActionResult> {
  const replayed = await runWebAction(replayDeadLetterAction, { id });

  revalidatePath("/dashboard");

  return replayed.ok ? { ok: true, message: "Replayed: it runs again in a moment." } : { ok: false, message: replayed.error };
}

export async function discardDeadLetter(id: string): Promise<ActionResult> {
  const discarded = await runWebAction(discardDeadLetterAction, { id });

  revalidatePath("/dashboard");

  return discarded.ok ? { ok: true, message: "Discarded." } : { ok: false, message: discarded.error };
}

export async function discardAllDeadLetters(): Promise<ActionResult> {
  const discarded = await runWebAction(discardAllDeadLettersAction, {});

  revalidatePath("/dashboard");

  return discarded.ok ? { ok: true, message: `Discarded ${deadLetterCountText(discarded.value.count)}.` } : { ok: false, message: discarded.error };
}
