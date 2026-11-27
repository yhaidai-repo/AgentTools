import { AsyncLocalStorage } from "node:async_hooks";
import type { RequestId } from "@modelcontextprotocol/sdk/types.js";

/** The MCP request whose tool call is running: a question to the person goes back on that call's own stream. */
export const toolCallRequest = new AsyncLocalStorage<RequestId>();
