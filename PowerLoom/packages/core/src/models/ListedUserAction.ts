import type { ActionDeclares } from "./ActionDeclares";
import type { ActionEffectName } from "./ActionEffectName";

export interface ListedUserAction {
  name: string;
  version: string;
  description: string;
  effect: ActionEffectName;
  declares: ActionDeclares;
  needsPersonYes: boolean;
}
