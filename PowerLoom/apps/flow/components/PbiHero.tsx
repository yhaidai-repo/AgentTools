import Link from "next/link";
import { PbiFact, PipelinePill, TimeAgo, TypeTag } from "@powerloom/ui";
import type { PbiPage } from "@/models/PbiPage";
import { pbiUrl } from "@/lib/webUrl";

// The PBI at hand, as Management's header shows it without its agent actions: its id, type and pipeline status, its title
// and the facts it has.
export function PbiHero({ page }: { page: PbiPage }) {
  const { pbi, parent } = page;

  return (
    <section className="pbi-hero">
      <div className="hero-top">
        <div className="hero-title">
          <div className="hero-id"><span className="id">{pbi.adoId}</span><TypeTag type={pbi.type} bugSource={pbi.bugSource} /><PipelinePill status={pbi.pipelineStatus} /></div>
          <h1>{pbi.title}</h1>
        </div>
      </div>
      <div className="hero-facts">
        {pbi.priority !== null && <PbiFact label="Priority"><span className="mono">P{pbi.priority}</span></PbiFact>}
        {pbi.assignedTo && <PbiFact label="Assigned">{pbi.assignedTo}</PbiFact>}
        {parent && <PbiFact label="Child of"><Link href={pbiUrl(parent.adoId)}>PBI-{parent.adoId}</Link></PbiFact>}
        <PbiFact label="Updated"><span className="mono"><TimeAgo date={pbi.changedAt} /></span></PbiFact>
      </div>
    </section>
  );
}
