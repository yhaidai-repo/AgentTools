import type { ChoiceGroup } from "./ChoiceGroup";

// What a confirm window says: a short title, the consequences, and the label of the button that goes ahead.
export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  /** The button that backs out; "Cancel" unless the confirm label itself says cancel (then "Keep"). */
  cancelLabel?: string;
  /** The action destroys or stops something: the button is rose and the window starts on Cancel. */
  isDanger?: boolean;
  /** Questions the window asks before it goes ahead (chooseDialog); the button stays off until each is answered. */
  groups?: ChoiceGroup[];
}
