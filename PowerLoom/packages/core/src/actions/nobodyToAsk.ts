/** Why an action that needs a person's yes doesn't run where the caller can't ask them. */
export function nobodyToAsk(actionName: string): string {
  return `${actionName} needs your yes; this chat can't ask, run it from PowerLoom (approval comes with A6).`;
}
