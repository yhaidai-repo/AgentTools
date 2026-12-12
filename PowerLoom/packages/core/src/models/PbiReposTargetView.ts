import type { PbiRepoEntry } from "./PbiRepoEntry";

// What a task shows for a step that changes a PBI's repos: the saved repos, the list the step asks for and the repos the vault offers.
export interface PbiReposTargetView {
  setting: "pbi.repos";
  stepIndex: number;
  adoId: number;
  current: PbiRepoEntry[];
  proposed: string[];
  catalog: string[];
}
