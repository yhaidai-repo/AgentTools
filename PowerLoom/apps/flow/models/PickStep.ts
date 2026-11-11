import type { StepName } from "./StepName";

/** A step of a done execution a person may pick to run again: choosable only while it is done; `following` are the steps after it. */
export interface PickStep extends StepName {
  isDone: boolean;
  /** Why it can't be picked; null while it can. */
  whyNot: string | null;
  following: StepName[];
}
