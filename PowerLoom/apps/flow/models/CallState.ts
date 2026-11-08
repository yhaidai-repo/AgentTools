/** What a node's panel says about calling an agent: it must hand off to it (required), may create its task (optional), or does not call it. */
export type CallState = "required" | "optional" | "off";
