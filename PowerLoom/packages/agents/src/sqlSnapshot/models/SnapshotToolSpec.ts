import type { ToolAnnotations } from "@agenttools/runtime";
import type { SnapshotManifest } from "@powerloom/sql";
import type { z } from "zod";
import type { OutsideToolResult } from "../../models/OutsideToolResult";
import type { SnapshotToolInput } from "./SnapshotToolInput";

// What differs between the plan tool and the export tool; the rest (input, manifest loading, logging) is shared.
export interface SnapshotToolSpec {
  name: string;
  description: string;
  connection: z.ZodEnum<Record<string, string>>;
  annotations: ToolAnnotations;
  run: (input: SnapshotToolInput, manifest: SnapshotManifest) => Promise<OutsideToolResult>;
}
