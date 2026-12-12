// A step whose target can't be offered as a control here: its PBI is in another vault, its agent or option is gone.
export interface UnavailableTargetView {
  setting: "unavailable";
  stepIndex: number;
  reason: string;
}
