// One scenario step as the GIF renderer ran it: whether its target resolved and the action succeeded.
export interface GuideGateStep {
  index: number;
  action: string;
  target: string | null;
  ok: boolean;
  problem: string | null;
}
