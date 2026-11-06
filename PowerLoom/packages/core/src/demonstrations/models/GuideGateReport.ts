import type { GuideGateStep } from "./GuideGateStep";

// The quality gate's verdict on one rendered demonstration scenario (design docs/demonstration-rendering.md): a GIF is
// saved only when it passed; a failed report blocks the task with its problems unless a later render of the scenario passes.
export interface GuideGateReport {
  scenario: string;
  passed: boolean;
  checkedAt: string;
  problems: string[];
  steps: GuideGateStep[];
  frames: number;
  durationMs: number;
  bytes: number;
  width: number;
  height: number;
  maskedRegions: number;
  hiddenRegions: number;
  endState: { expectedPath: string | null; actualPath: string | null; missingText: string[]; matched: boolean };
}
