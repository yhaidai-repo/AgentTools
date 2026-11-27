"use server";

import { deleteScheduleAction, tickScheduleAction } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { runWebAction } from "@/lib/actionContext";

// A regular task right away (user decision 2026-10-03), unless one of the schedule's tasks still waits; it shows in the
// task list, and what happened in the schedule's Last tick.
export async function createNowAction(form: FormData): Promise<void> {
  await runWebAction(tickScheduleAction, { id: Number(form.get("id")) });
  revalidatePath("/tasks");
}

export async function deleteScheduleServerAction(form: FormData): Promise<void> {
  await runWebAction(deleteScheduleAction, { id: Number(form.get("id")) });
  revalidatePath("/tasks");
}
