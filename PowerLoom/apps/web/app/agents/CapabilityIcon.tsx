import type { CapabilityKey } from "@powerloom/core";

// One line drawing per capability group, in the text's colour.
const PATHS: Record<CapabilityKey, string> = {
  code: "M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4",
  vault: "M4 1.5h5l3 3v10H4zM9 1.5v3h3M6 8h4M6 11h4",
  confluence: "M3 2h10v12H3zM5.5 5h5M5.5 8h5M5.5 11h3",
  drive: "M5.5 2h5l4 7-2.5 4.5h-8L1.5 9z",
  data: "M3 4c0-1.1 2.2-2 5-2s5 .9 5 2-2.2 2-5 2-5-.9-5-2zM3 4v8c0 1.1 2.2 2 5 2s5-.9 5-2V4M3 8c0 1.1 2.2 2 5 2s5-.9 5-2",
  azure: "M4.5 12.5h7a3 3 0 0 0 .4-6A4 4 0 0 0 4.3 7a2.75 2.75 0 0 0 .2 5.5z",
  browser: "M2 3h12v10H2zM2 6h12M4 4.5h.01M6 4.5h.01",
  web: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM1.5 8h13M8 1.5c2 2 2 11 0 13M8 1.5c-2 2-2 11 0 13",
  workItems: "M3 4h1.5M3 8h1.5M3 12h1.5M7 4h6M7 8h6M7 12h6",
  azureDevOps: "M2 2.5h3.5v11H2zM6.25 2.5h3.5v7h-3.5zM10.5 2.5H14v4h-3.5z",
  github: "M5 3v10M5 3a1.5 1.5 0 1 0 0 .01M5 13a1.5 1.5 0 1 0 0 .01M11 4.5a1.5 1.5 0 1 0 0 .01M11 6c0 3-6 2.5-6 5",
  sandbox: "M2 3h12v10H2zM4.5 6.5 6.5 8l-2 1.5M8 10h3",
  devhub: "M2 2.5h12v4.5H2zM2 9h12v4.5H2zM4.5 4.75h.01M4.5 11.25h.01",
  tasks: "M2 8h9M8 5l3 3-3 3M13.5 3v10",
  diagnostics: "M1.5 8h3l2-4.5 3 9 2-4.5h3",
  admin: "M2 4h7M11 4h3M9 2.5v3M2 8h3M7 8h7M5 6.5v3M2 12h8M12 12h2M10 10.5v3",
  builtin: "M8 1.5 14 5v6l-6 3.5L2 11V5zM2 5l6 3.5L14 5M8 8.5v6",
  custom: "M2 2.5h12v11H2zM5 6l-1.5 2L5 10M11 6l1.5 2L11 10M8.75 5.5l-1.5 5",
  actions: "M9 1.5 3.5 9H8l-1 5.5L12.5 7H8z",
  other: "M3.5 8h.01M8 8h.01M12.5 8h.01",
};

export function CapabilityIcon({ group }: { group: CapabilityKey }) {
  return (
    <svg className="capability-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d={PATHS[group]} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
