import { NO_CATEGORY } from "./skillList";

const SERIES_SLOTS = 12;

// A category's colour on the Skills tab: its place among every category in use (not only the filtered ones, so a filter
// never repaints a group) picks a series slot; skills with no category stay grey.
export function categoryColorOf(categories: string[], category: string): string {
  if (category === NO_CATEGORY) {
    return "var(--faint)";
  }

  const index = categories.filter((choice) => choice !== NO_CATEGORY).indexOf(category);

  return `var(--series-${(Math.max(index, 0) % SERIES_SLOTS) + 1})`;
}
