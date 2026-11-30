import type { GitHubValues } from "@/models/GitHubValues";

// The GitHub card's connection state, in the card's body like the Claude and Codex cards: a saved token means connected.
export function gitHubStatusLine(values: Pick<GitHubValues, "enabled" | "hasToken" | "login">): string {
  if (!values.hasToken) {
    const start = values.enabled ? "paste a token below" : "switch on, paste a token";

    return `Not connected: ${start} and save to list the owner's repos and fetch pull requests.`;
  }

  return values.login ? `Connected as ${values.login}.` : "Connected: a token is saved.";
}
