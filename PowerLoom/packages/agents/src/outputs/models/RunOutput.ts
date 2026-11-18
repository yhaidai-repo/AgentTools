// One typed output of a run's commit step (the kinds PowerLoom's POST /api/runs/{id}/outputs knows).
export interface RunOutput {
  kind: string;
  payload: object;
}
