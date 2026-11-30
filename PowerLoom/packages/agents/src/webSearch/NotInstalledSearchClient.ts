import type { WebSearchAnswer } from "./models/WebSearchAnswer";
import type { WebSearchClient } from "./models/WebSearchClient";
import { WebSearchRequestError } from "./WebSearchRequestError";

// The search client of a PowerLoom installed without SearXNG (an install option, user decision 2026-12-01): every search is
// refused with the way to add it, so search_web says so plainly and the agent uses its own search.
export class NotInstalledSearchClient implements WebSearchClient {
  search(): Promise<WebSearchAnswer> {
    return Promise.reject(new WebSearchRequestError(0, "SearXNG isn't installed on this PowerLoom; run pwsh scripts/install.ps1 -ChooseApps on the PC and add searxng"));
  }
}
