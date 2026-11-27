"use server";

import { removeSkillAction, restoreSkillAction, saveSkillAction, type Outcome, type SavedSkill } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runWebAction } from "@/lib/actionContext";
import type { ActionResult } from "@/models/ActionResult";

// PowerLoom writes PowerLoom's own skills (user decision 2026-10-01) and keeps the replaced version as a revision;
// the page runs the same commands a chat uses.
export async function saveSkill(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const name = String(form.get("name"));
  const saved = await runWebAction(saveSkillAction, { name, content: String(form.get("content") ?? ""), hash: String(form.get("hash")) });

  return finish(name, saved, () => "Saved. Agents use it from their next run.");
}

// A restore is a save of the old content, so the version it replaces becomes a revision too.
export async function restoreRevision(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const name = String(form.get("name"));
  const restored = await runWebAction(restoreSkillAction, { name, revisionId: Number(form.get("revisionId")), hash: String(form.get("hash")) });

  return finish(name, restored, (skill) => (skill.restoredFrom ? `Restored the version from ${skill.restoredFrom.slice(0, 16).replace("T", " ")} UTC.` : "Restored."));
}

// The skill's page is gone with it, so the Skills tab opens.
export async function removeSkill(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const removed = await runWebAction(removeSkillAction, { name: String(form.get("name")), hash: String(form.get("hash")) });

  if (!removed.ok) {
    return { ok: false, message: removed.error };
  }

  revalidatePath("/agents");
  redirect("/agents?tab=skills");
}

function finish(name: string, outcome: Outcome<SavedSkill>, done: (skill: SavedSkill) => string): ActionResult {
  if (!outcome.ok) {
    return { ok: false, message: outcome.error };
  }

  revalidatePath(`/skills/${name}`);

  return { ok: true, message: done(outcome.value) };
}
