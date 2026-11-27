// A stretch of planned time for one part of a stage. Times are UTC; the bound times are the whole part's when every
// duration takes its 80% bound.
export interface WorkScheduleSlot {
  pbiId: number | null;
  taskId: string | null;
  stage: string;
  kind: string;
  startsAt: string;
  endsAt: string;
  boundStartsAt: string;
  boundEndsAt: string;
  locked: boolean;
}
