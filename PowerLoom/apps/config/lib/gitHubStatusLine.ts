import type { GitHubValues } from "@/models/GitHubValues";

// The GitHub card's connection state, in the card's body like the Claude and Codex cards: a saved token means connected.
export function gitHubStatusLine(values: Pick<GitHubValues, "hasToken" | "login">): string {
  if (!values.hasToken) {
    return "Not connected: paste a token below and save to list the owner's repos and fetch pull requests.";
  }

  return values.login ? `Connected as ${values.login}.` : "Connected: a token is saved.";
}
