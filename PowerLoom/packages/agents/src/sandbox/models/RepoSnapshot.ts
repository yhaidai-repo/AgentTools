import type { SubmoduleSurvey } from "./SubmoduleSurvey";

// What a sandbox gets of a repo: the tar of its files (with its initialised submodules' files in place) and what became of its submodules.
export interface RepoSnapshot {
  tar: ReadableStream<Uint8Array>;
  submodules: SubmoduleSurvey;
}
