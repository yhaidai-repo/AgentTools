import { formOf } from "@powerloom/core/src/answerForms/formOf";
import { factProposalOf } from "@powerloom/core/src/facts/factProposalView";
import { isHumanTaskData } from "@powerloom/core/src/humanTasks";
import type { FindingData } from "@powerloom/core/src/models/FindingData";
import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import type { StepTargetView } from "@powerloom/core/src/models/StepTargetView";
import { hasOwnForm } from "../lib/hasOwnForm";
import { recommendedOf } from "../lib/recommendedOf";
import { stepTargetCards } from "../lib/stepTargetCards";
import type { FormAction } from "../models/FormAction";
import type { StepTargetActions } from "../models/StepTargetActions";
import type { TaskHrefs } from "../models/TaskHrefs";
import { CloseItemForm } from "./CloseItemForm";
import { FindingForm } from "./FindingForm";
import { StepView } from "./HumanTaskContent";
import { HumanTaskForms } from "./HumanTaskForms";

interface ItemOpenFormsProps {
  item: ItemDetail["item"];
  hrefs: TaskHrefs;
  /** The app's action that closes the item with the answer. */
  close: FormAction;
  /** The app's action that submits a finding to the vault's register. */
  submitFinding: FormAction;
  accept: string;
  /** What each step of a person's task changes in PowerLoom, with the values its control starts from (the item page's); none without controls. */
  stepTargets?: (StepTargetView | null)[];
  /** The app's actions behind those controls. */
  stepTargetActions?: StepTargetActions;
}

// The forms of an open human task, question or finding: on the item's page and in a list row that opens it in place.
export function ItemOpenForms({ item, hrefs, close, submitFinding, accept, stepTargets = [], stepTargetActions }: ItemOpenFormsProps) {
  if (item.kind === "finding") {
    return <FindingForms item={item} close={close} submitFinding={submitFinding} accept={accept} />;
  }

  const form = hasOwnForm(item.data) ? formOf(item.data) : null;
  const steps = isHumanTaskData(item.data) ? item.data.steps : [];
  const heading = item.kind === "question" ? "Your answer" : "Close the task";
  const cards = stepTargetActions && stepTargets.some((view) => view !== null) ? stepTargetCards(steps, stepTargets, hrefs) : null;
  const closeForm = { action: close, adoId: item.pbiId, itemId: item.id, kind: item.kind, accept, steps, stepViews: steps.map((step, index) => <StepView key={index} step={step} hrefs={hrefs} showChanges={cards === null} />), form, recommended: recommendedOf(item.data), factProposal: factProposalOf(item.data), userDecides: (item.data as { userDecides?: boolean }).userDecides === true };

  if (cards && stepTargetActions) {
    return <HumanTaskForms heading={heading} cards={cards} actions={stepTargetActions} closeForm={closeForm} />;
  }

  return (
    <>
      <h2>{heading}</h2>
      <CloseItemForm {...closeForm} />
    </>
  );
}

function FindingForms({ item, close, submitFinding, accept }: Omit<ItemOpenFormsProps, "hrefs">) {
  const form = hasOwnForm(item.data) ? formOf(item.data) : null;

  if (item.status === "in-progress") {
    return <p className="muted">Being added to the register; reload in a moment.</p>;
  }

  return (
    <>
      <h2>Submit to vault</h2>
      <FindingForm action={submitFinding} adoId={item.pbiId} itemId={item.id} title={item.title} text={item.body ?? ""} data={item.data as FindingData} />
      <h2>Or close it here</h2>
      <CloseItemForm action={close} adoId={item.pbiId} itemId={item.id} kind={item.kind} accept={accept} form={form} />
    </>
  );
}
