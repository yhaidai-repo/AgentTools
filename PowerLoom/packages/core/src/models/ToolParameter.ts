/** One input of a tool, as the Tools tab lists it under the tool: name, JSON type, whether the caller must give it. */
export interface ToolParameter {
  name: string;
  type: string;
  required: boolean;
  description: string;
}
