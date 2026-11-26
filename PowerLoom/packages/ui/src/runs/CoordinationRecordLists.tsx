import Link from "next/link";
import type { CoordinationDecision, CoordinationPlan, CoordinationPlanState, CoordinationRecord } from "@powerloom/core";
import type { RunHrefs } from "../models/RunHrefs";

const PLAN_DOTS: Record<CoordinationPlanState, string> = { pending: "off", "in-progress": "running", done: "ok", blocked: "warn" };

// What a task keeps for its runs, as the run and execution pages show it: the checklist with each item's state, then the
// decisions, oldest first, each with why it was taken, whether it is an assumption taken without a person, and its run.
export function CoordinationRecordLists({ record, hrefs }: { record: CoordinationRecord; hrefs: RunHrefs }) {
  return (
    <>
      {record.plan && <PlanList plan={record.plan} />}
      {record.decisions.length > 0 && <DecisionList decisions={record.decisions} hrefs={hrefs} />}
    </>
  );
}

function PlanList({ plan }: { plan: CoordinationPlan }) {
  return (
    <section className="agent-conversation">
      <h4 className="agent-conversation-head">Plan <small>{plan.items.filter((item) => item.state === "done").length} of {plan.items.length} done</small></h4>
      <ol className="agent-turns" aria-label="Plan">
        {plan.items.map((item, index) => (
          <li key={index} className="agent-turn">
            <div className="agent-turn-meta">
              <span className={`dot ${PLAN_DOTS[item.state]}`} />
              <span className="coordination-text">{item.item}</span>
              <span className="agent-turn-status">{item.state}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function DecisionList({ decisions, hrefs }: { decisions: CoordinationDecision[]; hrefs: RunHrefs }) {
  return (
    <section className="agent-conversation">
      <h4 className="agent-conversation-head">Decisions <small>{decisions.length}</small></h4>
      <ol className="agent-turns" aria-label="Decisions">
        {decisions.map((decision, index) => (
          <li key={index} className="agent-turn">
            <div className="agent-turn-meta">
              <span className="coordination-text">{decision.what}</span>
              {decision.assumption && <span className="agent-turn-status">assumption</span>}
              <Link href={hrefs.run(decision.runId)}>RUN-{decision.runId}</Link>
            </div>
            <div className="agent-turn-status coordination-text">{decision.why}</div>
          </li>
        ))}
      </ol>
    </section>
  );
}
