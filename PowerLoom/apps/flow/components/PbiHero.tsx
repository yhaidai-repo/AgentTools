import Link from "next/link";
import { TimeAgo, TypeTag, WorkFact, WorkHeader, pbiWorkStatus } from "@powerloom/ui";
import type { PbiPage } from "@/models/PbiPage";
import { pbiUrl } from "@/lib/webUrl";

// The PBI at hand, as Management's header shows it without its agent actions: its id, type and pipeline status, its title
// and the facts it has.
export function PbiHero({ page }: { page: PbiPage }) {
  const { pbi } = page;

  return (
    <WorkHeader
      id={pbi.adoId}
      kind={<TypeTag type={pbi.type} bugSource={pbi.bugSource} />}
      status={pbiWorkStatus(pbi.pipelineStatus)}
      title={pbi.title}
      facts={{
        own: <OwnFacts page={page} />,
        time: <WorkFact label="Updated"><span className="mono"><TimeAgo date={pbi.changedAt} /></span></WorkFact>,
      }}
    />
  );
}

function OwnFacts({ page }: { page: PbiPage }) {
  const { pbi, parent } = page;

  return (
    <>
      {pbi.priority !== null && <WorkFact label="Priority"><span className="mono">P{pbi.priority}</span></WorkFact>}
      {pbi.assignedTo && <WorkFact label="Assigned">{pbi.assignedTo}</WorkFact>}
      {parent && <WorkFact label="Child of"><Link href={pbiUrl(parent.adoId)}>PBI-{parent.adoId}</Link></WorkFact>}
    </>
  );
}
