import type { FixPlace } from "./FixPlace";

// A fix task's place, or why the task can't run (the task is blocked with the reason before a run starts).
export type FixPlaceProblem = { place: FixPlace; problem: null } | { place: null; problem: string };
