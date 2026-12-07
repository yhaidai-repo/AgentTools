// A vault the agent app already set up is reconfigured, or configured again when the setup has new steps since then.
export function configureVaultLabel(agent: string, isSetUp: boolean, isOutdated = false): string {
  if (isOutdated) {
    return `Configure again with ${agent}`;
  }

  return `${isSetUp ? "Reconfigure" : "Configure"} with ${agent}`;
}
