import type { ActionDeclares } from "../../models/ActionDeclares";

export interface StubRun {
  declares?: Partial<ActionDeclares>;
  timeoutSeconds?: number;
  input?: unknown;
  localHosts?: string[];
  maxInvokes?: number;
  maxHeapMegabytes?: number;
}
