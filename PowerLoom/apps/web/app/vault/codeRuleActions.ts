"use server";

import { promoteCodeRulesAction, retireCodeRuleAction } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { runWebAction } from "@/lib/actionContext";
import { promoteInputOf, promotedMessage, retireInputOf, retiredMessage } from "@/lib/codeRuleChanges";
import { requireVault } from "@/lib/currentVault";
import type { ActionResult } from "@/models/ActionResult";
import type { PromoteRulesRequest } from "@/models/PromoteRulesRequest";
import type { RetireRuleRequest } from "@/models/RetireRuleRequest";

// The web's vault mount is read-only: a rule is retired or made global through PowerLoom, and the page waits for it.
export async function retireRuleServerAction(request: RetireRuleRequest): Promise<ActionResult> {
  const done = await runWebAction(retireCodeRuleAction, retireInputOf(await requireVault(), request));

  revalidatePath("/vault");

  return done.ok ? { ok: true, message: retiredMessage(request.id) } : { ok: false, message: done.error };
}

export async function promoteRulesServerAction(request: PromoteRulesRequest): Promise<ActionResult> {
  const done = await runWebAction(promoteCodeRulesAction, promoteInputOf(await requireVault(), request));

  revalidatePath("/vault");

  return done.ok ? { ok: true, message: promotedMessage(done.value) } : { ok: false, message: done.error };
}
