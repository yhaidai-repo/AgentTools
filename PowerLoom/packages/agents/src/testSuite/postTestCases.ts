import { postPowerLoom } from "../powerloomPost";
import type { PowerLoomAnswer } from "../models/PowerLoomAnswer";
import type { SaveTestCasesBody } from "./models/SaveTestCasesBody";
import type { SavedTestCasesAnswer } from "./models/SavedTestCasesAnswer";

// The one way a run's cases reach the vault's suite: PowerLoom's API saves them under the repo's locks and numbers them (the runner never writes a note).
// A refusal is an answer, not an error: the report keeps the run's cases and says what the suite didn't take.
export function postTestCases(powerloomUrl: string, vault: string, body: SaveTestCasesBody, fetcher: typeof fetch = fetch): Promise<PowerLoomAnswer<SavedTestCasesAnswer>> {
  return postPowerLoom<SavedTestCasesAnswer>(powerloomUrl, vault, "test-cases/save", body, fetcher);
}
