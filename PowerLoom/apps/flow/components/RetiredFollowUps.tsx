import Link from "next/link";
import { Panel } from "@powerloom/ui";
import type { RetiredFollowUp } from "@powerloom/core/src/models/RetiredFollowUp";
import { taskUrl } from "@/lib/webUrl";

// The agents' own follow-up tasks this execution cancelled when it started or continued, because its steps do their work; nothing while there are none.
export function RetiredFollowUps({ followUps }: { followUps: readonly RetiredFollowUp[] | undefined }) {
  if (!followUps || followUps.length === 0) {
    return null;
  }

  return (
    <Panel title="Replaced by this execution's steps" aside={<small>{followUps.length}</small>}>
      <ul className="retired-follow-ups">
        {followUps.map((followUp) => <li key={followUp.id}><Link href={taskUrl(followUp.id)} className="step-id">{followUp.id}</Link> <span>{followUp.title}</span></li>)}
      </ul>
    </Panel>
  );
}
