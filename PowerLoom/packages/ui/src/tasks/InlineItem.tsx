import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import type { FormAction } from "../models/FormAction";
import type { TaskHrefs } from "../models/TaskHrefs";
import { ItemContent } from "./ItemContent";
import { ItemOpenForms } from "./ItemOpenForms";

interface InlineItemProps {
  item: ItemDetail["item"];
  hrefs: TaskHrefs;
  /** The app's action that closes the item with the answer. */
  close: FormAction;
  /** The app's action that submits a finding to the vault's register. */
  submitFinding: FormAction;
  accept: string;
}

// An open human task, question or finding as a list row opens it in place: what it says and the same forms as the item's own page.
export function InlineItem({ item, hrefs, close, submitFinding, accept }: InlineItemProps) {
  return (
    <div className="inline-item">
      <ItemContent item={item} hrefs={hrefs} editable={false} />
      <ItemOpenForms item={item} hrefs={hrefs} close={close} submitFinding={submitFinding} accept={accept} />
    </div>
  );
}
