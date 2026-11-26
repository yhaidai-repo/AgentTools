// A linked work item of a fix task as the run reads it: what it is, its states now, its description with the repro steps and its
// acceptance criteria.
export interface FixWorkItem {
  adoId: number;
  type: string;
  title: string;
  adoState: string;
  pipelineStatus: string;
  descriptionMd: string | null;
  acceptanceCriteriaMd: string | null;
}
