// One stage of an estimate as the `stages` column of pbi_estimate and task_estimate holds it.
export interface EstimateStage {
  stage: string;
  agentHours: number;
  userHours: number;
}
