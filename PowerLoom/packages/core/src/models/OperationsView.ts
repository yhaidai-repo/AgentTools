import type { OperationsSettings } from "./OperationsSettings";
import type { OperationsValues } from "./OperationsValues";

// What settings.get and the Configuration app show: what was saved (null = unset), what applies now, and what applies
// while nothing is saved (the .env default, never the saved value).
export interface OperationsView {
  saved: OperationsSettings;
  effective: OperationsValues;
  defaults: OperationsValues;
}
