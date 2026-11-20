import type { ActionResult } from "../models/ActionResult";
import type { FormOutcome } from "../models/FormOutcome";

// An empty file input posts one nameless empty file; it is not a chosen file.
export function chosenFiles(data: FormData, field: string): File[] {
  return data.getAll(field).filter((entry): entry is File => entry instanceof File && entry.name !== "");
}

// React clears the form after its action, so a failed create hands the chosen files back to the input. Each failure
// gets its own array, which is what tells the input to put them back again.
export function outcomeOf(result: ActionResult, data: FormData, field: string): FormOutcome {
  const files = chosenFiles(data, field);

  if (result.ok || files.length === 0) {
    return { result };
  }

  return { result, restore: files };
}
