const TITLE_MAX = 120;

/** What a node's title template is filled with: the flow's name, the PBI the flow runs for (null for none) and the target as the tasks name it. */
export interface NodeTitleNames {
  flow: string;
  pbiId: number | null;
  target: string;
}

/** The node's title with `{kind}`, `{agent}`, `{flow}`, `{pbi}` (PBI-<id>, or nothing) and `{target}` filled in, cut at 120 characters. A mirror of the backend's FlowTaskData.TitleOf: change both together. */
export function nodeTitleOf(node: { id: string; title?: string; kind?: string; agent?: string }, names: NodeTitleNames): string {
  const values: [string, string][] = [
    ["kind", node.kind ?? ""],
    ["agent", node.agent ?? ""],
    ["flow", names.flow],
    ["pbi", names.pbiId === null ? "" : `PBI-${names.pbiId}`],
    ["target", names.target],
  ];

  const filled = values.reduce((title, [placeholder, value]) => fill(title, placeholder, value), node.title ?? node.kind ?? node.id).trim();

  return filled.length <= TITLE_MAX ? filled : filled.slice(0, TITLE_MAX);
}

function fill(text: string, placeholder: string, value: string): string {
  return text.replace(new RegExp(`\{${placeholder}\}`, "gi"), () => value);
}

/** The names an execution's node titles are filled from: the target is the PBI it runs for when there is one, else its target task, else the execution (the backend's FlowTaskData.TargetOf). */
export function nodeTitleNamesOf(execution: { id: string; itemId: string | null; pbiId: number | null }, flowName: string): NodeTitleNames {
  const target = execution.pbiId === null ? execution.itemId ?? execution.id : `PBI-${execution.pbiId}`;

  return { flow: flowName, pbiId: execution.pbiId, target };
}
