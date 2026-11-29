import type { SnapshotOwner } from "@powerloom/core";
import type { BuildContent } from "@powerloom/db";
import type { RunOutput } from "../outputs/models/RunOutput";
import type { HandOverNote } from "./models/HandOverNote";
import { INSPECT_SCHEMA_VERSION } from "../planning/readPlan";
import { handOverBlock } from "./handOverPackage";

// The outputs of a successful run's build, for PowerLoom to write in one step: the build as the owner's (the PBI's or the task's)
// next version, with the inspect snapshot it was read from; and, when the run handed over, the branch, its worktree and the
// pull request description above what the agent wrote in the task that takes the build (a person's, or the next step's in a
// flow that needs none), so whoever publishes the branch has them whatever the package says.
export function buildOutputs(owner: SnapshotOwner, build: { content: BuildContent; inspect: unknown }, note: HandOverNote | null): RunOutput[] {
  const written: RunOutput = { kind: "build", payload: { owner, content: build.content, inspect: build.inspect, schemaVersion: INSPECT_SCHEMA_VERSION, planVersion: build.content.planVersion ?? null } };

  return note ? [written, { kind: "hand-over-note", payload: { taskId: note.taskId, block: handOverBlock(build.content, note.isHeld) } }] : [written];
}

const HOLD_PREFIX = "PowerLoom: ";
const HOLD_SUFFIX = " (review the branch, push, open the pull request) keeps this worktree until it closes";

// Why the worktree is held: the hand-over task that keeps it until it closes.
export function holdReason(handOverId: string): string {
  return `${HOLD_PREFIX}${handOverId}${HOLD_SUFFIX}`;
}

// The hand-over task a worktree's hold names, or null for a hold that is not PowerLoom's.
export function holdItemIdOf(reason: string): string | null {
  const id = reason.startsWith(HOLD_PREFIX) && reason.endsWith(HOLD_SUFFIX) ? reason.slice(HOLD_PREFIX.length, reason.length - HOLD_SUFFIX.length) : "";

  return /^\S+$/.test(id) ? id : null;
}
