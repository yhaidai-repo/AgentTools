import type { TaskAction } from "../models/TaskAction";

// The fixed list of actions a task is (plan AB, user 2026-11-11): today's task types under the labels people use. An agent's
// "Takes tasks of type" picks from it; the types agents created in the UI add their own. The vault review and the meeting are
// system tasks, so a person doesn't pick them; the legacy design reads as Plan. In its own file that imports nothing at run time
// so agentStages derives the user's task types from it without an import cycle.
export const TASK_ACTIONS: readonly TaskAction[] = [
  { kind: "refinement", label: "Refine" },
  { kind: "research", label: "Research" },
  { kind: "planning", label: "Plan" },
  { kind: "implement", label: "Implement" },
  { kind: "test", label: "Test" },
  { kind: "review", label: "Review" },
  { kind: "demonstration", label: "Demonstrate" },
  { kind: "docs", label: "Document" },
  { kind: "fix", label: "Fix" },
];
