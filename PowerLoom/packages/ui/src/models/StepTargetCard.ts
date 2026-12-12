import type { StepTargetView } from "@powerloom/core/src/models/StepTargetView";

// One targeted step of an open person's task as the page draws it: the control's data, what to call it and the page that
// changes the same thing.
export interface StepTargetCard {
  view: StepTargetView;
  title: string;
  /** The settings page of the same change, in the app that shows the task. */
  link: { href: string; label: string };
}
