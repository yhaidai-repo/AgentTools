import type { WorkScheduleRequest } from "./WorkScheduleRequest";

export interface WorkScheduleSaveRequest extends WorkScheduleRequest {
  actor: string;
  runId: number | null;
}
