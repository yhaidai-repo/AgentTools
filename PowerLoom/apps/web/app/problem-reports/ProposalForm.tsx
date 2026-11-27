"use client";

import { useActionState, useState } from "react";
import { KeptForm, ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@/models/ActionResult";
import type { ReceivedReportDetail } from "@/lib/problemReports";
import { canApprove, canDismiss } from "@/lib/problemReportStatuses";
import { decideReportAction } from "./actions";
import { ProposalFields } from "./ProposalFields";

// The proposal the Report desk agent made, editable, with the reply and the author's three decisions. The form stays after a
// decision so its result stays visible; a settled report only shows what was decided, without buttons.
export function ProposalForm({ report }: { report: ReceivedReportDetail }) {
  const [result, decide, isDeciding] = useActionState<ActionResult | null, FormData>(decideReportAction.bind(null, report.id), null);
  const [type, setType] = useState(report.proposal?.type ?? "issue");
  const approvable = canApprove(report.status);
  const withIntent = (intent: string) => (data: FormData) => {
    data.set("intent", intent);
    decide(data);
  };

  return (
    <KeptForm action={withIntent("approve")} actions={{ quiet: withIntent("approve-quiet"), dismiss: withIntent("dismiss") }} className="panel settings-card">
      <fieldset className="settings-body" disabled={!approvable || isDeciding}>
        <ProposalFields proposal={report.proposal} fallbackTitle={report.report?.title ?? report.subject} type={type} onTypeChange={setType} />
        <label className="field">
          <span>Reply to the sender<small>optional</small></span>
          <textarea name="reply" rows={6} defaultValue={report.replyText ?? ""} />
        </label>
      </fieldset>
      <div className="settings-foot">
        <ResultLine result={result} />
        {approvable && <button type="submit" disabled={isDeciding}>Approve</button>}
        {approvable && <button type="submit" data-action="quiet" disabled={isDeciding}>Approve without reply</button>}
        {canDismiss(report.status) && <button type="submit" data-action="dismiss" disabled={isDeciding}>Dismiss</button>}
      </div>
    </KeptForm>
  );
}
