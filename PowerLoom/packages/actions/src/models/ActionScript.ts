import type { ActionDeclares } from "@powerloom/core/src/models/ActionDeclares";

export interface ActionScript {
  /** The one file the action was bundled into. */
  bundlePath: string;
  declares: ActionDeclares;
  timeoutSeconds: number;
}
