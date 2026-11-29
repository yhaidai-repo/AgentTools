import type { BugText } from "@powerloom/core/src/models/BugText";
import { MarkdownField } from "./MarkdownField";

export function BugTextFields({ bug, onBug }: { bug: BugText; onBug: (bug: BugText) => void }) {
  return (
    <>
      <MarkdownField label="Repro steps" name="reproStepsMd" rows={8} value={bug.reproSteps} onChange={(reproSteps) => onBug({ ...bug, reproSteps })} placeholder="1. Open … 2. Press …" />
      <MarkdownField label="Expected result" name="expectedResultMd" rows={4} value={bug.expectedResult} onChange={(expectedResult) => onBug({ ...bug, expectedResult })} placeholder="What should happen" />
      <MarkdownField label="Actual result" name="actualResultMd" rows={4} value={bug.actualResult} onChange={(actualResult) => onBug({ ...bug, actualResult })} placeholder="What happens instead" />
    </>
  );
}
