import type { CheckRunRequest } from "./CheckRunRequest";

/** What the checks of one run share: the request, the clock and the trees a check has already run in (they are put back before the next one). */
export interface CheckRunContext {
  request: CheckRunRequest;
  now: () => number;
  usedFolders: Set<string>;
}
