import type { ActionLookup } from "@powerloom/actions";
import { builtInEffectOf } from "./builtInEffectOf";
import { builtInRefusalOf } from "./builtInRefusalOf";

/** What the loader checks a user action's manifest against. */
export const builtInLookup: ActionLookup = { effectOf: builtInEffectOf, refusalOf: builtInRefusalOf };
