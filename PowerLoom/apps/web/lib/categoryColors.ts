const SERIES_SLOTS = 12;

// A category's colour in a table grouped by category (Skills, Code rules): its place among every category in use (not
// only the filtered ones, so a filter never repaints a group) picks a series slot; the catch-all category stays grey.
export function categoryColorOf(categories: string[], category: string, catchAll: string | null = null): string {
  if (category === catchAll) {
    return "var(--faint)";
  }

  const index = categories.filter((choice) => choice !== catchAll).indexOf(category);

  return `var(--series-${(Math.max(index, 0) % SERIES_SLOTS) + 1})`;
}
