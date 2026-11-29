import type { RunSession } from "@powerloom/core/src/models/RunSession";
import type { ReactNode } from "react";
import { LocalTime } from "../components/LocalTime";
import { sessionCostText } from "../lib/sessionLooks";

// What a sub-agent was asked and how it ran, above its own messages and tool calls: the prompt of the call that started it,
// its model, when it started, and its cost: an estimate from its tokens, since the runtime books a sub-agent's spend only into the run's.
export function SessionBrief({ session }: { session: RunSession }) {
  return (
    <dl className="session-brief">
      {session.ask && <BriefFact label="Asked"><span className="session-ask">{session.ask}</span></BriefFact>}
      {session.model && <BriefFact label="Model"><span className="mono">{session.modelLabel ?? session.model}</span></BriefFact>}
      {session.startedAt && <BriefFact label="Started"><LocalTime date={session.startedAt} shows="time" /></BriefFact>}
      <BriefFact label="Cost">{sessionCostText(session)}</BriefFact>
    </dl>
  );
}

function BriefFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="session-brief-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
