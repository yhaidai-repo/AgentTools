// What a person is asked to approve: building this commit of an unpushed branch on this PC, and why it is asked (the control or build files it changes).
export interface BuildApprovalSubject {
  repo: string;
  branch: string;
  sha: string;
  files: string[];
}
