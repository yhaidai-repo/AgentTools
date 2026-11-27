import type { ActionDeclares } from "@powerloom/core/src/models/ActionDeclares";

export interface StubRun {
  declares?: Partial<ActionDeclares>;
  timeoutSeconds?: number;
  input?: unknown;
  localHosts?: string[];
  maxInvokes?: number;
  maxHeapMegabytes?: number;
}
