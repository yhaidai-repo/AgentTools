import type { HookEntry } from "./HookEntry";

/** The hooks of one matcher of a hook event in a Claude settings file. */
export interface HookMatcher {
  hooks?: HookEntry[];
}
