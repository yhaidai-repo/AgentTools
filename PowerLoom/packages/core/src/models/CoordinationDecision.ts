// One decision a run recorded (record_decision); `assumption` is one it took without a person, as on an Auto run.
export interface CoordinationDecision {
  what: string;
  why: string;
  assumption: boolean;
  runId: number;
  at: string;
}
