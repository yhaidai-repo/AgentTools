// A comment of a fix task as the run reads it: where it is, its status now, the issue and the person's answer (null when there is none).
export interface FixComment {
  id: string;
  status: string;
  filePath: string;
  startLine: number;
  endLine: number;
  severity: string;
  bodyMd: string;
  answerMd: string | null;
}
