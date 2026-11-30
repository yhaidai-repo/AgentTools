import type { RunSession } from "@powerloom/core/src/models/RunSession";
import type { ReactNode } from "react";
import { LocalTime } from "../components/LocalTime";
import { sessionCostText } from "../lib/sessionLooks";

// What a sub-agent was asked and how it ran, above its own messages and tool calls: the prompt of the call that started it,
// its model, when it started, and its cost: a share of the run's, since the runtime books a sub-agent's spend only into the run's.
export function SessionBrief({ session }: { session: RunSession }) {
  return (
    <dl className="session-brief">
      {session.ask && <BriefFact label="Asked"><span className="session-ask">{session.ask}</span><FullPrompt session={session} /></BriefFact>}
      <BriefFact label="Model">{session.model ? <span className="mono">{session.modelLabel ?? session.model}</span> : "not recorded"}</BriefFact>
      {session.startedAt && <BriefFact label="Started"><LocalTime date={session.startedAt} /></BriefFact>}
      <BriefFact label="Cost">{sessionCostText(session)}</BriefFact>
    </dl>
  );
}

// The prompt as sent, behind a fold, when the short text above is not all of it.
function FullPrompt({ session }: { session: RunSession }) {
  if (!session.fullAsk || session.fullAsk === session.ask) {
    return null;
  }

  return (
    <details className="session-ask-full">
      <summary>Show full prompt</summary>
      <pre className="run-input">{session.fullAsk}</pre>
    </details>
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
