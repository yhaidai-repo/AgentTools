import type { RunConfig, RunConfigLoop } from "@powerloom/core";

// The first message's statement of the run config (data.runConfig): what the run may create, what it must hand off to
// and whether it waits for approval. The tools refuse what it forbids; this tells the agent before it tries.
export function runConfigBlock(config: RunConfig): string {
  const loop = config.loop ? [`loop: ${loopLine(config.loop)}`] : [];

  return ["<run-config>", `approval: ${approvalLine(config)}`, `must hand off: ${mustHandOffLine(config)}`, `may create: ${createLine(config)}`, ...loop, "</run-config>"].join("\n");
}

function loopLine(loop: RunConfigLoop): string {
  const place = `round ${loop.round} of at most ${loop.max} (the loop runs ${loop.max} times at most).`;

  if (!loop.decider) {
    return `${place} Your step is part of a loop that goes on until the agent closing it stops.`;
  }

  return loop.round >= loop.max
    ? `${place} This is the last round: you can't hand back to the loop's first step. Hand on to the step after the loop (with what is still open), or stop.`
    : `${place} You decide whether the loop goes another round: hand back to its first step (the next round), hand on to the step after the loop, or stop when nothing is left to do.`;
}

function approvalLine(config: RunConfig): string {
  return config.approval === "ask"
    ? "ask. A person approves before what follows starts: hand your output to a person for review (hand_off to person, item task, intent review, gate approve)."
    : "auto. No review is required: don't hand one off, what follows starts without it. A question with a suggested default is answered with it at once.";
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
