import type { StackSource } from "@powerloom/devhub";
import type { OutsideToolResult } from "../../models/OutsideToolResult";

export type SourcesImport = { ok: true; sources: StackSource[] } | { ok: false; result: OutsideToolResult };
