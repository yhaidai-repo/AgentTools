import { StatTile } from "@/components/StatTile";
import type { StateLevel, SystemStatus } from "@/lib/systemStatus";
import { toneOfState, worstTone } from "@/lib/tone";
import type { Tone } from "@/models/Tone";
import { AttentionList } from "./AttentionList";
import { DeadLetterTile } from "./DeadLetterTile";

// The numbers that say whether PowerLoom is well: the system with what needs attention, the agent-runner and the dead
// letters.
export function HealthBand({ status }: { status: SystemStatus }) {
  const stuck = status.runs.filter((run) => run.stuck).length;

  return (
    <div className="grid three start">
      <SystemTile status={status} />
      <StatTile label="agent-runner" value={runnerValue(status)} note={`${status.runs.length} running · ${stuck} stuck`} tone={problemTone(status.runner.state)} />
      <DeadLetterTile messaging={status.messaging} />
    </div>
  );
}

// "All OK" lights up; otherwise the issues, each one a line of the list.
function SystemTile({ status }: { status: SystemStatus }) {
  const issues = status.attention.length;
  const tone: Tone = issues === 0 ? "good" : worstTone(status.attention.map((item) => toneOfState(item.severity)));

  return (
    <StatTile label="System" value={issues === 0 ? "All OK" : `${issues} ${issues === 1 ? "issue" : "issues"}`} note={issues === 0 ? "every part answers" : <AttentionList items={status.attention} deadLetters={status.messaging.deadLetters} />} tone={tone} />
  );
}

function runnerValue(status: SystemStatus): string {
  if (!status.runner.reachable) {
    return "Down";
  }

  return status.runner.runningTask ? "Running" : "Idle";
}

// A healthy part stays plain: only problems take a colour.
function problemTone(state: StateLevel): Tone {
  return state === "ok" ? "plain" : toneOfState(state);
}
