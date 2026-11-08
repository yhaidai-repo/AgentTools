"use server";

import { revalidatePath } from "next/cache";
import { requireVault } from "@/lib/currentVault";
import { powerloom, powerloomResult } from "@/lib/powerloom";
import type { ActionResult } from "@/models/ActionResult";

// Local SQL (user decision 2026-11-06), kept by PowerLoom apart from Read SQL: the vault's switch and its connections on
// this PC. PowerLoom refuses a connection whose server is not on this PC; which agents may write is each agent's own switch.
export async function saveLocalSqlAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const enabled = form.get("enabled") === "on";
  const saved = await powerloom.PUT("/api/vaults/{vault}/local-sql", { params: { path: { vault: await requireVault() } }, body: { enabled } });
  const result = powerloomResult(saved, enabled ? "Saved. Agents with Local SQL switched on may change the enabled connections." : "Saved. Local SQL is off: no agent changes this vault's local databases.");

  revalidatePath("/settings");

  return result;
}

export async function addLocalSqlConnectionAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const added = await powerloom.POST("/api/vaults/{vault}/local-sql/connections", {
    params: { path: { vault: await requireVault() } },
    body: { name: text(form, "name"), connectionString: text(form, "connectionString") },
  });

  revalidatePath("/settings");

  return added.data ? { ok: true, message: `${added.data.name} added and enabled.` } : powerloomResult(added, "");
}

// Tests the typed string without saving it; the agent-runner signs in with the agents' SQL driver.
export async function testLocalSqlConnectionAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return testConnection({ name: text(form, "name") || null, connectionString: text(form, "connectionString") });
}

export async function testSavedLocalSqlConnectionAction(name: string): Promise<ActionResult> {
  return testConnection({ name, connectionString: null });
}

export async function setLocalSqlConnectionEnabledAction(name: string, enabled: boolean): Promise<void> {
  await powerloom.PUT("/api/vaults/{vault}/local-sql/connections/{name}/enabled", { params: { path: { vault: await requireVault(), name } }, body: { enabled } });
  revalidatePath("/settings");
}

export async function removeLocalSqlConnectionAction(name: string): Promise<void> {
  await powerloom.DELETE("/api/vaults/{vault}/local-sql/connections/{name}", { params: { path: { vault: await requireVault(), name } } });
  revalidatePath("/settings");
}

async function testConnection(body: { name: string | null; connectionString: string | null }): Promise<ActionResult> {
  const checked = await powerloom.POST("/api/vaults/{vault}/local-sql/test", { params: { path: { vault: await requireVault() } }, body });

  return checked.data ? { ok: checked.data.ok, message: checked.data.message } : powerloomResult(checked, "");
}

function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "").trim();
}
