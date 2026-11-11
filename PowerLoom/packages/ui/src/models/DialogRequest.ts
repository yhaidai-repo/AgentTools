import type { Chosen } from "./Chosen";
import type { ConfirmOptions } from "./ConfirmOptions";

// One window the page was asked to show: a question (Cancel and confirm) or a notice (OK only).
export interface DialogRequest {
  options: ConfirmOptions;
  isNotice: boolean;
  /** What the person chose, for a window with choices; confirmed with nothing to choose, it is left out. */
  resolve: (accepted: boolean, chosen?: Chosen) => void;
}
