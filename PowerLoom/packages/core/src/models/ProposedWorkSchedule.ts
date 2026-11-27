import type { WorkScheduleForecast } from "./WorkScheduleForecast";

/** The forecast a proposal is about and the item that asks the user; itemId is null when there is nothing to apply. */
export interface ProposedWorkSchedule {
  forecast: WorkScheduleForecast;
  itemId: string | null;
}
