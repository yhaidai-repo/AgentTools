// A step that sets the work branch of a PBI; `base` null leaves the base branch as it is.
export interface PbiBranchTarget {
  setting: "pbi.branch";
  adoId: number;
  branch: string;
  base: string | null;
}
