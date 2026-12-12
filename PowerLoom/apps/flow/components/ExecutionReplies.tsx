import { MarkdownText } from "@powerloom/ui";
import Link from "next/link";
import { replyStatus } from "@/lib/replyStatus";
import { taskHrefs } from "@/lib/taskHrefs";
import type { RunView } from "@/lib/views";
import type { StepAgents } from "@/models/StepAgents";
import { StatusBadge } from "./StatusBadge";

export function ExecutionReplies({ sessions, agents }: { sessions: readonly RunView[]; agents: StepAgents }) {
  if (sessions.length === 0) {
    return null;
  }

  return (
    <article className="card" aria-label="Replies">
      <h3>Replies</h3>
      <ul className="agent-turns">
        {sessions.map((session) => <Reply key={session.runId} session={session} agentLabel={agents.labels.get(session.agent) ?? session.agent} />)}
      </ul>
    </article>
  );
}

function Reply({ session, agentLabel }: { session: RunView; agentLabel: string }) {
  const status = replyStatus(session.outcome);

  return (
    <li className="agent-turn">
      <div className="agent-turn-meta">
        <strong>{agentLabel}</strong>
        <Link href={session.runUrl}>Open run</Link>
        <StatusBadge tone={status.tone} label={status.label} />
      </div>
      {session.resultBody ? <MarkdownText text={session.resultBody} hrefs={taskHrefs} /> : null}
    </li>
  );
}
