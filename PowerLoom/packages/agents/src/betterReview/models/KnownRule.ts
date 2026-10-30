import type { ReviewRuleWording } from "@powerloom/core";

// A rule a new one is compared with: an active rule of the repo (ref "RV-021") or one this run drafted from another source.
export interface KnownRule extends ReviewRuleWording {
  ref: string;
}
