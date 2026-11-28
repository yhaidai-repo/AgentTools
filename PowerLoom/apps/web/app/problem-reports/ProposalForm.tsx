"use client";

import { useActionState, useState, type KeyboardEvent } from "react";
import { KeptForm, ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@/models/ActionResult";
import type { ReceivedReportDetail } from "@/lib/problemReports";
import { canApprove, canDismiss, canSendReply } from "@/lib/problemReportStatuses";
import { decideReportAction } from "./actions";
import { ProposalFields } from "./ProposalFields";

// The proposal the Report desk agent made, editable, with the reply and the author's three decisions. The form stays after a
// decision so its result stays visible; a settled report only shows what was decided, without buttons, except "Send reply" and
// "Dismiss" on an approved one whose reply never went out.
export function ProposalForm({ report }: { report: ReceivedReportDetail }) {
  const [result, decide, isDeciding] = useActionState<ActionResult | null, FormData>(decideReportAction.bind(null, report.id), null);
  const [type, setType] = useState(report.proposal?.type ?? "issue");
  const approvable = canApprove(report.status);
  const replyDue = canSendReply(report);
  const withIntent = (intent: string) => (data: FormData) => {
    data.set("intent", intent);
    decide(data);
  };

  return (
    <KeptForm action={withIntent("approve")} actions={{ quiet: withIntent("approve-quiet"), dismiss: withIntent("dismiss"), reply: withIntent("reply") }} onKeyDown={ignoreEnterInInputs} className="panel settings-card">
      <fieldset className="settings-body" disabled={!(approvable || replyDue) || isDeciding}>
        <fieldset className="form-part" disabled={!approvable}>
          <ProposalFields proposal={report.proposal} fallbackTitle={report.report?.title ?? report.subject} type={type} onTypeChange={setType} />
        </fieldset>
        <label className="field">
          <span>Reply to the sender<small>{replyDue ? "not sent" : "optional"}</small></span>
          <textarea name="reply" rows={6} defaultValue={report.replyText ?? ""} />
        </label>
      </fieldset>
      <div className="settings-foot">
        <ResultLine result={result} />
        {approvable && <button type="submit" disabled={isDeciding}>Approve</button>}
        {approvable && <button type="submit" data-action="quiet" disabled={isDeciding}>Approve without reply</button>}
        {canDismiss(report) && <button type="submit" data-action="dismiss" formNoValidate disabled={isDeciding}>Dismiss</button>}
        {replyDue && <button type="submit" data-action="reply" disabled={isDeciding}>Send reply</button>}
      </div>
    </KeptForm>
  );
}

// KeptForm sends Enter in a field as a submit, which here would approve the report: only a button decides.
function ignoreEnterInInputs(event: KeyboardEvent<HTMLFormElement>) {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
  }
}
