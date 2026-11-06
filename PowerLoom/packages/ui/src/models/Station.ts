import type { StationState } from "./StationState";

// One stop of a station line: the web's PBI pipeline and the Flow app's executions draw their progress with it.
export interface Station {
  key: string;
  name: string;
  state: StationState;
  /** The small text under the name: how long it took, how many runs. */
  detail: string;
  /** Why the station is held, in the warning colour under the detail (waiting on you, agent disabled); null when it is not. */
  note: string | null;
}
