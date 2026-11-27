import type { BuildFailure } from "./BuildFailure";

/** What a step of a build gives. */
export type BuildStep<T> = { ok: true; value: T } | BuildFailure;
