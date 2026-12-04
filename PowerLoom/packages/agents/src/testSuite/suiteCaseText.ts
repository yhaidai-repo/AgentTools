import type { TestCase } from "@powerloom/core";
import type { PlannedText } from "./models/PlannedText";

// Whether the planned text differs from the saved one (spacing and case set aside; a `none` data is no data; a source left out keeps the saved one).
export function textChanged(planned: PlannedText, saved: TestCase): boolean {
  const same = (left: string, right: string) => normal(left) === normal(right);
  const data = planned.data.trim().toLowerCase() === "none" ? "" : planned.data;

  return !(same(planned.title, saved.title) && same(planned.criterion, saved.criterion) && same(planned.expected, saved.expected) && same(data, saved.data)
    && same(planned.source ?? saved.source, saved.source) && planned.steps.length === saved.steps.length && planned.steps.every((step, index) => same(step, saved.steps[index])));
}

function normal(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}
