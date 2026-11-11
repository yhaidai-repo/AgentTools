// A vault the agent app already set up is reconfigured; any other is configured.
export function configureVaultLabel(agent: string, isSetUp: boolean): string {
  return `${isSetUp ? "Reconfigure" : "Configure"} with ${agent}`;
}
