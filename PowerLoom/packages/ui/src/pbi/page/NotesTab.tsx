import type { UserNotesView } from "@powerloom/core/src/models/UserNotesView";
import { Panel } from "../../components/Panel";
import type { FormAction } from "../../models/FormAction";
import { UserNotesForm } from "./UserNotesForm";

// The `## Notes` section of the PBI's vault note: also editable in Obsidian, and the agents read it with the note.
export function NotesTab({ adoId, notes, action }: { adoId: number; notes: UserNotesView; action: FormAction }) {
  if (notes.text === null) {
    return <Panel><p className="empty">{notes.problem}</p></Panel>;
  }

  return (
    <Panel title="My notes" aside={<small>the PBI note&apos;s Notes section; refinement, research and planning read them</small>}>
      <UserNotesForm adoId={adoId} text={notes.text} action={action} />
    </Panel>
  );
}
