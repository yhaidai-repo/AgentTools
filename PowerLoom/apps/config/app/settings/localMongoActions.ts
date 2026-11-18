"use server";

import { revalidatePath } from "next/cache";
import { requireVault } from "@/lib/currentVault";
import { powerloom, powerloomResult } from "@/lib/powerloom";
import type { ActionResult } from "@powerloom/ui";

// Local Mongo (user decision 2026-11-18), kept by PowerLoom apart from Read Azure's Mongo accounts: the vault's switch and its
// connections on this PC. PowerLoom refuses a connection whose server is not on this PC; which agents may read them is each
// agent's own switch.
export async function saveLocalMongoAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const enabled = form.get("enabled") === "on";
  const saved = await powerloom.PUT("/api/vaults/{vault}/local-mongo", { params: { path: { vault: await requireVault() } }, body: { enabled } });
  const result = powerloomResult(saved, enabled ? "Saved. Agents with Local Mongo switched on may use the enabled connections." : "Saved. Local Mongo is off: no agent uses this vault's local Mongo servers.");

  revalidatePath("/", "layout");

  return result;
}

// A string is checked and saved; without one PowerLoom starts a Mongo server on this PC and registers it under the name.
export async function addLocalMongoConnectionAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const connectionString = text(form, "connectionString");
  const added = await powerloom.POST("/api/vaults/{vault}/local-mongo/connections", {
    params: { path: { vault: await requireVault() } },
    body: { name: text(form, "name"), connectionString: connectionString || null },
  });

  revalidatePath("/", "layout");

  return added.data ? { ok: true, message: `${added.data.name} ${connectionString ? "added and enabled" : "started, added and enabled"}.` } : powerloomResult(added, "");
}

export async function setLocalMongoConnectionEnabledAction(name: string, enabled: boolean): Promise<void> {
  await powerloom.PUT("/api/vaults/{vault}/local-mongo/connections/{name}/enabled", { params: { path: { vault: await requireVault(), name } }, body: { enabled } });
  revalidatePath("/", "layout");
}

// A server PowerLoom started is removed with its connection (its data stays on its volume).
export async function removeLocalMongoConnectionAction(name: string): Promise<void> {
  await powerloom.DELETE("/api/vaults/{vault}/local-mongo/connections/{name}", { params: { path: { vault: await requireVault(), name } } });
  revalidatePath("/", "layout");
}

function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "").trim();
}
