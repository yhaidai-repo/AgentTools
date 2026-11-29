import type { OfferedTool } from "./OfferedTool";

/** A tool PowerLoom has, from its definition (generated, never from what a run was given): who has it is set by the
 *  agents' own Config, through the grants. A grant is an integration switch of the Config, or a setting named in toolGrants. */
export interface CatalogTool extends OfferedTool {
  /** What gives a run the tool: empty when every agent has it, else the grants of which an agent needs one. Null when no run has it. */
  grants: string[] | null;
  /** What gives a chat (over PowerLoom's MCP server) the tool, as `grants`; null when chats don't have it. */
  chatGrants: string[] | null;
}
