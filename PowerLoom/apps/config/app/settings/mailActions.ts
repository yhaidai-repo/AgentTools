"use server";

import { revalidatePath } from "next/cache";
import { requireVault } from "@/lib/currentVault";
import { disconnectMailbox, saveDefaultSender, saveLinkJob, saveMailOAuth, saveMailbox, saveTrusted, sendTestMail, testMailbox } from "@/lib/mailApi";
import type { ActionResult } from "@powerloom/ui";

// The mail settings' changes (plan AD), each one a call of PowerLoom's mail API (lib/mailApi.ts) for the current vault.

// The OAuth apps of Gmail and Microsoft 365: each install registers its own. An empty secret keeps the saved one.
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

// The whole PowerLoom's trusted addresses, not the current vault's.
export async function saveTrustedAddressesAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await saveTrusted(form));
}

export async function saveDefaultSenderAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await saveDefaultSender(form));
}

export async function disconnectMailboxAction(id: string): Promise<ActionResult> {
  return changed(await disconnectMailbox(await requireVault(), id));
}

function changed(result: ActionResult): ActionResult {
  revalidatePath("/", "layout");

  return result;
}
