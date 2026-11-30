// The one sentence a command or tool answers with while the vault has no such integration.
export function notConnectedMessage(system: "Azure DevOps" | "GitHub", vault: string): string {
  return `${system} isn't connected in vault ${vault}.`;
}
