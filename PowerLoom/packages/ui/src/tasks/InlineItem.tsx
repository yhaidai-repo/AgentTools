import { formOf } from "@powerloom/core/src/answerForms/formOf";
import { isHumanTaskData } from "@powerloom/core/src/humanTasks";
import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import { hasOwnForm } from "../lib/hasOwnForm";
import { recommendedOf } from "../lib/recommendedOf";
import type { FormAction } from "../models/FormAction";
import type { TaskHrefs } from "../models/TaskHrefs";
import { CloseItemForm } from "./CloseItemForm";
import { StepView } from "./HumanTaskContent";
import { ItemContent } from "./ItemContent";

interface InlineItemProps {
  item: ItemDetail["item"];
  hrefs: TaskHrefs;
  /** The app's action that closes the item with the answer. */
  close: FormAction;
  accept: string;
}

// An open human task, question or finding as a list row opens it in place: what it says and the form that answers it (its
// answer form, or the text box and Dismiss), the same CloseItemForm as the item's own page. A finding is added to the register
// on its page; here it is answered or dismissed.
export function InlineItem({ item, hrefs, close, accept }: InlineItemProps) {
  const form = hasOwnForm(item.data) ? formOf(item.data) : null;
  const steps = isHumanTaskData(item.data) ? item.data.steps : [];

  return (
    <div className="inline-item">
      <ItemContent item={item} hrefs={hrefs} editable={false} />
      <CloseItemForm action={close} adoId={item.pbiId} itemId={item.id} kind={item.kind} accept={accept} steps={steps} stepViews={steps.map((step, index) => <StepView key={index} step={step} hrefs={hrefs} />)} form={form} recommended={recommendedOf(item.data)} />
    </div>
  );
}
