import { getPbiUserNotesAction } from "@powerloom/core";
import type { UserNotesView } from "@/models/UserNotesView";
import { runWebAction } from "./actionContext";

export async function loadUserNotes(adoId: number): Promise<UserNotesView> {
  const notes = await runWebAction(getPbiUserNotesAction, { adoId });

  return notes.ok ? { text: notes.value.text, problem: null } : { text: null, problem: notes.error };
}
