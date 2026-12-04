"use server";

import { createTaskAction, retireTestCaseAction, runAgentAction, updateTestCaseAction } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { runWebAction } from "@/lib/actionContext";
import { requireVault } from "@/lib/currentVault";
import { AUTOTEST_AGENT, approveInputOf, regressionStartedMessage, regressionTaskInputOf, retireInputOf } from "@/lib/testCaseChanges";
import type { ActionResult } from "@/models/ActionResult";
import type { RegressionRequest } from "@/models/RegressionRequest";
import type { TestCaseChangeRequest } from "@/models/TestCaseChangeRequest";
import type { TestCaseRetirementRequest } from "@/models/TestCaseRetirementRequest";

// The web's vault mount is read-only: a case is approved or retired through PowerLoom, and the tab waits for it.
// Starting a regression is the OK for it (user decision 2026-12-03): the task is made and its agent started at once.
export async function runRegressionServerAction(request: RegressionRequest): Promise<ActionResult> {
  const created = await runWebAction(createTaskAction, regressionTaskInputOf(await requireVault(), request));

  if (!created.ok || created.value.taskId === null) {
    return { ok: false, message: created.ok ? created.value.message : created.error };
  }

  const started = await runWebAction(runAgentAction, { id: AUTOTEST_AGENT, taskId: created.value.taskId });

  revalidatePath("/tasks");

  return started.ok ? { ok: true, message: `${regressionStartedMessage(request)} ${created.value.taskId}.` } : { ok: false, message: `${created.value.taskId} was created, but Autotest did not start: ${started.error}` };
}

export async function approveTestCaseServerAction(request: TestCaseChangeRequest): Promise<ActionResult> {
  const done = await runWebAction(updateTestCaseAction, approveInputOf(await requireVault(), request));

  revalidatePath("/reviews");

  return done.ok ? { ok: true, message: `${request.id} approved.` } : { ok: false, message: done.error };
}

export async function retireTestCaseServerAction(request: TestCaseRetirementRequest): Promise<ActionResult> {
  const done = await runWebAction(retireTestCaseAction, retireInputOf(await requireVault(), request));

  revalidatePath("/reviews");

  return done.ok ? { ok: true, message: `${request.id} retired.` } : { ok: false, message: done.error };
}
