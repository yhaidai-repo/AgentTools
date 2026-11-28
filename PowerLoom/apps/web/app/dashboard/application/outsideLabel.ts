const OUTSIDE_LABELS: Record<string, string> = {
  "sql-server": "SQL Server",
  azure: "Azure",
  mongo: "Mongo",
  devhub: "DevHub",
  confluence: "Confluence",
  ado: "Azure DevOps",
};

// How the "Agents read" rows name an outside system; PowerLoom's own component id when it has no name here.
export function outsideLabel(component: string): string {
  return OUTSIDE_LABELS[component] ?? component;
}
