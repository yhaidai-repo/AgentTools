import type { ChoiceGroup } from "../models/ChoiceGroup";
import type { Chosen } from "../models/Chosen";

/** What each group has chosen when its window opens. */
export function initialChosen(groups: readonly ChoiceGroup[]): Chosen {
  return Object.fromEntries(groups.map((group) => [group.name, [...group.initial]]));
}

/** The group's values after the person clicked `value`: a `one` group takes it, a `many` group toggles it. */
export function chosenAfterClick(group: ChoiceGroup, chosen: readonly string[], value: string): string[] {
  if (group.mode === "one") {
    return [value];
  }

  return chosen.includes(value) ? chosen.filter((existing) => existing !== value) : [...chosen, value];
}

/** True when every group has at least its `min` of choosable values chosen: the window's button may go ahead. */
export function isComplete(groups: readonly ChoiceGroup[], chosen: Chosen): boolean {
  return groups.every((group) => (chosen[group.name] ?? []).length >= group.min);
}
