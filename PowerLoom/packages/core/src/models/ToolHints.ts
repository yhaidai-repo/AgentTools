/** What a tool's definition says about its effect: it only reads, or its change is hard to undo. */
export interface ToolHints {
  readOnly?: boolean;
  destructive?: boolean;
}
