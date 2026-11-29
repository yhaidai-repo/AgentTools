"use server";

import { revalidatePath } from "next/cache";
import { requireVault } from "@/lib/currentVault";
import { disconnectMailbox, saveLinkJob, saveMailOAuth, saveMailbox, sendTestMail, testMailbox } from "@/lib/mailApi";
import type { ActionResult } from "@powerloom/ui";

// The mail settings' changes (plan AD), each one a call of PowerLoom's mail API (lib/mailApi.ts) for the current vault.

// The Microsoft 365 OAuth app: each install registers its own (Gmail uses the Google account's client). An empty secret keeps the saved one.
export async function saveMailOAuthAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await saveMailOAuth(await requireVault(), form));
}

// A mailbox to connect or change. Gmail and Microsoft 365 sign in afterwards.
export async function saveMailboxAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await saveMailbox(await requireVault(), form));
}

// The vault's one link job: the mailbox it reads and the subjects it looks for.
export async function saveLinkJobAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await saveLinkJob(await requireVault(), form));
}

export async function testMailboxAction(id: string): Promise<ActionResult> {
  return testMailbox(await requireVault(), id);
}

export async function sendTestMailAction(id: string): Promise<ActionResult> {
  return sendTestMail(await requireVault(), id);
}

export async function disconnectMailboxAction(id: string): Promise<ActionResult> {
  return changed(await disconnectMailbox(await requireVault(), id));
}

function changed(result: ActionResult): ActionResult {
  revalidatePath("/", "layout");

  return result;
}
