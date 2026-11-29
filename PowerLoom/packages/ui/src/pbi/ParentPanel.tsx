import type { PbiChoice } from "@powerloom/core/src/models/PbiChoice";
import { PbiPicker } from "./PbiPicker";

// The optional parent of a new PBI or bug: a PBI at any depth, picked with the shared PBI picker, posted as `parent`.
export function ParentPanel({ search }: { search: (text: string) => Promise<PbiChoice[]> }) {
  return (
    <div className="panel new-pbi-side">
      <PbiPicker search={search} name="parent" label="Parent" hint="optional; a PBI at any depth" />
    </div>
  );
}
