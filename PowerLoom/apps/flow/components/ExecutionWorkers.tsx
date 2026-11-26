import Link from "next/link";
import type { CoordinationWorker } from "@/models/CoordinationWorker";
import type { CoordinationWorkerStatus } from "@/models/CoordinationWorkerStatus";
import { CancelWorkerButton } from "./CancelWorkerButton";
import { StatusBadge } from "./StatusBadge";

const TONES: Record<CoordinationWorkerStatus, string> = {
  queued: "open",
  running: "running",
  answered: "done",
  done: "done",
  failed: "failed",
  stopped: "cancelled",
  blocked: "blocked",
  "waiting for approval": "waits",
};

// Where each of the execution's workers stands, one line each: its agent, its run, task or approval question, its status and Cancel
// while there is something to cancel. Nothing for an execution without workers.
export function ExecutionWorkers({ executionId, workers }: { executionId: string; workers: CoordinationWorker[] }) {
  if (workers.length === 0) {
    return null;
  }

  return (
    <article className="card">
      <ul className="agent-turns" aria-label="Workers">
        {workers.map((worker) => <WorkerLine key={worker.key} executionId={executionId} worker={worker} />)}
      </ul>
    </article>
  );
}

function WorkerLine({ executionId, worker }: { executionId: string; worker: CoordinationWorker }) {
  return (
    <li className="agent-turn">
      <div className="agent-turn-meta">
        <code>{worker.agent}</code>
        <Link href={worker.href}>{worker.label}</Link>
        <StatusBadge tone={TONES[worker.status]} label={worker.status} />
        {worker.cancel && <CancelWorkerButton executionId={executionId} label={worker.label} worker={worker.cancel} />}
      </div>
    </li>
  );
}
