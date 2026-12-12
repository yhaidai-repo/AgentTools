import type { PbiBranchValues } from "./PbiBranchValues";

// What a task shows for a step that sets a PBI's work branch; a child item has no base of its own.
export interface PbiBranchTargetView {
  setting: "pbi.branch";
  stepIndex: number;
  adoId: number;
  isChild: boolean;
  current: PbiBranchValues;
  proposed: PbiBranchValues;
}
