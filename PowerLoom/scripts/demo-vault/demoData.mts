// The demo vault's content (docs/demonstration-rendering.md): neutral, generic and fixed, so every demonstration shows
// the same screens and nothing needs masking. No customer, project or person names; ids stay stable across re-seeds.

/** Local PBI ids for the demo vault, far above PowerLoom's own local sequence (9,000,001 upwards). */
export const FIRST_DEMO_PBI = 9_990_001;

export const DEMO_PBIS = [
  { title: "Export the monthly summary as CSV", state: "Active", status: "ready-for-dev", effort: 3 },
  { title: "Add a search box to the item list", state: "New", status: "ready-for-refinement", effort: 5 },
  { title: "Show the last sync time on the dashboard", state: "Active", status: "development", effort: 2 },
  { title: "Remember the selected filters between visits", state: "New", status: "new", effort: 3 },
  { title: "Let administrators rename a workspace", state: "Done", status: "done", effort: 8 },
  { title: "Fix the date format in exported files", state: "Active", status: "ready-for-test", effort: 1 },
] as const;

export const DEMO_ITERATION = "DEMO\\Sprint 1";
export const DEMO_AREA = "DEMO";

/** The sandbox settings a demonstration starts from: the public registries only. */
export const DEMO_SANDBOX = { packageHosts: ["api.nuget.org", "registry.npmjs.org"], image: "" };

export const DEMO_PROBLEM_REPORTS = [
  { agentId: "research", kind: "source_unreachable", tool: "search_web", target: "search.example.test", saw: "The search service answered 503 Service Unavailable twice.", workaround: "other_tool", instead: "Read the linked documentation pages directly.", impact: "weaker_evidence" },
  { agentId: "refinement", kind: "no_results", tool: "read_pages", target: "docs.example.test", saw: "No page matched \"export format\".", workaround: "other_query", instead: "Searched for \"CSV export\".", impact: "none" },
] as const;

export function pbiDescription(title: string): string {
  return `As a user I want to ${title.charAt(0).toLowerCase()}${title.slice(1)}, so that routine work takes fewer steps.`;
}
