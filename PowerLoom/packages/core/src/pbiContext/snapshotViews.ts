import type { BuildVersion } from "../models/BuildVersion";
import type { PlanVersion } from "../models/PlanVersion";
import { runRef } from "./refNames";

// The plan as its reviewers and the implementation read it, with the run that wrote it.
export function planView(latest: PlanVersion): object {
  return { version: latest.version, run: latest.runId === null ? null : runRef(latest.runId), createdAt: latest.createdAt, ...latest.plan };
}

// The implementation as the hand-over's reviewer and later agents read it, with the run that wrote it.
export function buildView(latest: BuildVersion): object {
  return { version: latest.version, run: latest.runId === null ? null : runRef(latest.runId), createdAt: latest.createdAt, ...latest.build };
}
