import type { ActionDeclares } from "@powerloom/core/src/models/ActionDeclares";
import type { CalledActionEffect } from "../../models/CalledActionEffect";

/** What an action's `action.json` says. */
export interface ActionManifest extends ActionDeclares {
  name: string;
  version: string;
  description: string;
  /** The TypeScript file that calls `defineAction`, as a path inside the action's folder. */
  entry: string;
  effect: CalledActionEffect;
  needsPersonYes: boolean;
  timeoutSeconds: number;
}
