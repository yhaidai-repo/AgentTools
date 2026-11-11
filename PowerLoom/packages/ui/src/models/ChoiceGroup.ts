import type { ChoiceOption } from "./ChoiceOption";

// One question of a confirm window with choices: pick one of the options (`one`) or any of them (`many`), at least `min`.
export interface ChoiceGroup {
  name: string;
  legend: string;
  mode: "one" | "many";
  options: ChoiceOption[];
  /** The values chosen when the window opens. */
  initial: string[];
  min: number;
}
