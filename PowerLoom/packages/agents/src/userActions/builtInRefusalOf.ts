import { BUILT_IN_ACCESS } from "./builtInAccess";

/** Why a user action may not call this built-in at all, whatever the input, or null. */
export function builtInRefusalOf(actionName: string): string | null {
  const access = Object.hasOwn(BUILT_IN_ACCESS, actionName) ? BUILT_IN_ACCESS[actionName] : null;

  if (!access) {
    return "it isn't listed for user actions";
  }

  return access.kind === "refused" ? access.reason : null;
}
