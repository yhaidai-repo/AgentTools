// DELETE /cases/{owner}: the closed case and its recording's files in the recordings volume (video, trace).
export interface ClosedCase {
  case: string;
  artifacts: string[];
}
