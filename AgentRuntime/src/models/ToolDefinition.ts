import type { z } from "zod";
import type { ToolAnnotations } from "./ToolAnnotations";
import type { ToolCallContext } from "./ToolCallContext";
import type { ToolResult } from "./ToolResult";

// Provider-neutral tool; each runtime adapter converts it to its own format.
export interface ToolDefinition<Shape extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  description: string;
  input: Shape;
  /** `call` is left out by an adapter that can't report progress, and by callers outside a run. */
  handler: (input: z.infer<z.ZodObject<Shape>>, call?: ToolCallContext) => Promise<ToolResult>;
  /** The tool only fills state the host keeps in memory until the run ends; a host continuing the conversation in a new
   *  run calls it again with the earlier inputs to rebuild that state. Tools that read, or write at once, leave it off. */
  replayOnResume?: boolean;
  /** What a host rebuilding state from an earlier call runs instead of `handler`: a call accepted under an earlier, looser rule
   *  (an input that is required now) is taken again as it was, and only a live call is held to today's. */
  replayHandler?: (input: z.infer<z.ZodObject<Shape>>) => Promise<ToolResult>;
  /** Rebuilds in-memory state from an earlier call's input and result without running the tool again (e.g. a read's
   *  source id for evidence checks); a host continuing a conversation calls it for each earlier successful call. */
  restore?: (input: unknown, output: string) => void;
  /** The result is the content itself (a file, a command's output), so an adapter must not rewrite words in it. */
  verbatim?: boolean;
  /** What a client may gate on (an MCP client's permission mode); left out = a plain write. */
  annotations?: ToolAnnotations;
}
