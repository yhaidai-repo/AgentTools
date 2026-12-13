import { registerPathOf, type FactProposalView } from "@powerloom/core/src/facts/factProposalView";
import { isRecommendedOption } from "./optionText";

const REJECT = "Reject";
const FIELD = "answer:decision";

interface FactProposalActionsProps {
  proposal: FactProposalView;
  disabled: boolean;
}

// A fact proposal's answer: one row with the registers it can be added to (the proposer's suggestion first and filled, the
// others outlined), then Reject, quiet and apart at the end. A click submits the form, so its optional comment
// (FactProposalComment) is written before the click.
export function FactProposalActions({ proposal, disabled }: FactProposalActionsProps) {
  return (
    <div className="fact-actions" role="group" aria-label="Where should this go?">
      {proposal.registers.map((button) => <RegisterButton key={button} button={button} path={registerPathOf(proposal.project, button)} isSuggested={isRecommendedOption(button, proposal.recommended)} disabled={disabled} />)}
      <button type="submit" name={FIELD} value={REJECT} disabled={disabled} className="quiet" formNoValidate>{REJECT}</button>
    </div>
  );
}

function RegisterButton({ button, path, isSuggested, disabled }: { button: string; path: string | null; isSuggested: boolean; disabled: boolean }) {
  const title = path ? `Adds it to ${path}` : undefined;

  if (isSuggested) {
    return <button type="submit" name={FIELD} value={button} disabled={disabled} title={title}>{button}<small className="suggested">Suggested</small></button>;
  }

  return <button type="submit" name={FIELD} value={button} disabled={disabled} title={title} className="secondary">{button}</button>;
}
