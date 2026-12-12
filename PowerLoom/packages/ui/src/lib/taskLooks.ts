import type { TaskLike } from "@powerloom/core/src/models/TaskLike";
import { taskBucket } from "@powerloom/core/src/tasks/taskLooks";

// The bucket and its rule live in core (shared with task.list); the tags and pills are here, for both apps.

// The kinds' tags: human work is warm (user request 2026-10-18: tasks for humans stand out), agent work keeps the cool
// colours of its pipeline stage.
const KIND_TAGS: Record<string, { label: string; tone: string }> = {
  human: { label: "Human task", tone: "kind-human" },
  question: { label: "Question", tone: "kind-human" },
  finding: { label: "Finding", tone: "kind-finding" },
  refinement: { label: "Refinement", tone: "kind-refine" },
  research: { label: "Research", tone: "kind-refine" },
  planning: { label: "Planning", tone: "kind-design" },
  design: { label: "Planning", tone: "kind-design" },
  implement: { label: "Implementation", tone: "kind-design" },
  docs: { label: "Docs", tone: "kind-docs" },
  review: { label: "Review", tone: "kind-review" },
  "vault-review": { label: "Vault review", tone: "kind-docs" },
  meeting: { label: "Meeting", tone: "kind-meeting" },
  test: { label: "Test", tone: "kind-review" },
  "test-report": { label: "Test report", tone: "kind-review" },
  "demonstration": { label: "Demonstration", tone: "kind-review" },
  "demonstration-result": { label: "Demonstration guide", tone: "kind-review" },
  coordination: { label: "Coordination", tone: "kind-design" },
  inspection: { label: "Inspection", tone: "kind-review" },
  fix: { label: "Fix", tone: "kind-design" },
  "problem-report": { label: "Problem report", tone: "kind-human" },
};

// A fact proposal is a question to the person that holds nothing (core's isFactProposal).
const FACT_TAG = { label: "Fact to confirm", tone: "kind-human" };

// A worker's hand-off question that the flow's Coordinator decides (core's isCoordinatorHandOff): the person may still answer it.
const HAND_OFF_TAG = { label: "Coordinator decides", tone: "kind-human" };

// A custom task type an agent handles ("data-fix") reads as words ("Data fix"), never as a raw id.
function readableKind(kind: string): string {
  const words = kind.replace(/[-_]+/g, " ").trim();

  return words.length === 0 ? kind : words.charAt(0).toUpperCase() + words.slice(1);
}

const CLOSED_LABELS: Record<string, string> = { done: "Done", answered: "Answered", final: "Done", cancelled: "Cancelled", dismissed: "Rejected", superseded: "Superseded", deleted: "Deleted" };

export function kindTag(kind: string, isFactProposal = false, isCoordinatorHandOff = false): { label: string; tone: string } {
  if (isFactProposal) {
    return FACT_TAG;
  }

  if (isCoordinatorHandOff) {
    return HAND_OFF_TAG;
  }

  return KIND_TAGS[kind] ?? { label: readableKind(kind), tone: "kind-docs" };
}

// The status pill: "Waits for you" pulses amber, a running agent task pulses cyan, held is dashed, closed is quiet.
export function taskState(task: TaskLike, isCoordinatorHandOff = false): { label: string; tone: string } {
  const bucket = taskBucket(task);

  if (bucket === "you") {
    return isCoordinatorHandOff ? { label: "With the Coordinator", tone: "task-open" } : { label: "Waits for you", tone: "task-wait" };
  }

  if (bucket === "held") {
    return { label: "Held", tone: "task-held" };
  }

  if (bucket === "open") {
    return task.status === "in-progress" ? { label: "Running", tone: "task-run" } : { label: "Open", tone: "task-open" };
  }

  return { label: CLOSED_LABELS[task.status] ?? task.status, tone: bucket === "done" ? "task-done" : "task-off" };
}
