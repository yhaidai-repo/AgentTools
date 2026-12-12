import { getPbiUserNotesAction } from "../actions/getPbiUserNotesAction";
import { runAction } from "../actions/runAction";
import type { ActionContext } from "../models/ActionContext";
import type { UserNotesView } from "../models/UserNotesView";

export async function loadUserNotes(context: ActionContext, adoId: number): Promise<UserNotesView> {
  const notes = await runAction(getPbiUserNotesAction, context, { adoId });

  return notes.ok ? { text: notes.value.text, problem: null } : { text: null, problem: notes.error };
}
