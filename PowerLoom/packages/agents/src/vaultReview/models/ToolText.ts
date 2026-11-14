// What a vault-review tool answers the agent with; `isError` when the call was not noted.
export interface ToolText {
  text: string;
  isError?: boolean;
}
