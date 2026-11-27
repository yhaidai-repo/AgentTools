import type { Outcome } from "./Outcome";
import type { ProposedWorkSchedule } from "./ProposedWorkSchedule";
import type { SavedWorkSchedule } from "./SavedWorkSchedule";
import type { WorkScheduleForecast } from "./WorkScheduleForecast";
import type { WorkScheduleRequest } from "./WorkScheduleRequest";
import type { WorkScheduleSaveRequest } from "./WorkScheduleSaveRequest";

// A vault's planned dates (PowerLoom's schedule API), as against the task schedules that run on a cron.
export interface WorkSchedulePort {
  readWorkSchedule(vault: string): Promise<Outcome<SavedWorkSchedule>>;
  // Writes nothing.
  forecastWorkSchedule(vault: string, request: WorkScheduleRequest): Promise<Outcome<WorkScheduleForecast>>;
  // Saves the forecast it computes, unless that leaves the saved slots as they are.
  saveWorkSchedule(vault: string, request: WorkScheduleSaveRequest): Promise<Outcome<WorkScheduleForecast>>;
  // Asks the user to apply that save, in place of an earlier proposal still open.
  proposeWorkSchedule(vault: string, request: WorkScheduleSaveRequest): Promise<Outcome<ProposedWorkSchedule>>;
}
