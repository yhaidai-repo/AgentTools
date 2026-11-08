import type { RunConfig } from "@powerloom/core";

// The first message's statement of the run config (data.runConfig): what the run may create, what it must hand off to
// and whether it waits for approval. The tools refuse what it forbids; this tells the agent before it tries.
export function runConfigBlock(config: RunConfig): string {
  return ["<run-config>", `approval: ${approvalLine(config)}`, `must hand off: ${mustHandOffLine(config)}`, `may create: ${createLine(config)}`, "</run-config>"].join("\n");
}

function approvalLine(config: RunConfig): string {
  return config.approval === "ask"
    ? "ask. A person approves before what follows starts: hand your output to a person for review (hand_off to person, item task, intent review, gate approve)."
    : "auto. No review is required: don't hand one off, what follows starts without it.";
}

function mustHandOffLine(config: RunConfig): string {
  return config.mustHandOff.length === 0
    ? "nothing in particular. Hand off only when the work needs it."
    : `${config.mustHandOff.join(", ")}. Hand off to each one yourself (hand_off, intent continue): nothing else creates it, and your task is blocked until you have.`;
}

function createLine(config: RunConfig): string {
  if (config.createTasks === null) {
    return "the task types your Config allows (hand_off, create_task). A person can always be asked.";
  }

  return config.createTasks.length === 0 ? "no task type. A person can always be asked." : `${config.createTasks.join(", ")}. A person can always be asked.`;
}
