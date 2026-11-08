import type { OperationsSettings } from "./OperationsSettings";
import type { OperationsValues } from "./OperationsValues";

// What settings.get and the Configuration app show: what was saved (null = unset) and what applies now.
export interface OperationsView {
  saved: OperationsSettings;
  effective: OperationsValues;
}
