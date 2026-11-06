import type { SensitiveType } from "@powerloom/core";
import type { VaultRules } from "./VaultRules";

// `sensitive-rules.json` at a vault's root: the rules of each sensitive type that has none built in.
export type SensitiveRulesFile = Partial<Record<SensitiveType, VaultRules>>;
