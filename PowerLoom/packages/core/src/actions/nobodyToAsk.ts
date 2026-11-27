/** Why an action that needs a person's yes doesn't run where the caller has no way to ask them. */
export function nobodyToAsk(actionName: string): string {
  return `${actionName} needs a person's yes, and this caller can't ask for it, so it didn't run.`;
}
