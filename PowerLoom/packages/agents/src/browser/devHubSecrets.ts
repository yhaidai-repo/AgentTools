import type { DevHubAccess } from "../models/DevHubAccess";
import { placeholderNames } from "./secretPlaceholders";

export const SECRETS_NEED_DEVHUB = "Secrets need DevHub: they stay in DevHub on the host (DevSecrets). Switch on the vault's DevHub (Settings → DevHub) and start it on the host; until then type no secret.";

export type SecretValues = { ok: true; values: Map<string, string> } | { ok: false; message: string; denied: boolean };

// DevHub's redaction list for a case's MCP, or none: without DevHub there are no secrets to hide, and a DevHub that
// doesn't answer must not keep the browser from opening.
export async function redactionValues(devHub: DevHubAccess | null): Promise<string[]> {
  if (!devHub) {
    return [];
  }

  const answer = await devHub.client.redactionValues();

  return answer.ok ? answer.value.values : [];
}

// The values the texts' placeholders name, from DevHub; none asked for needs no DevHub.
export async function placeholderValues(devHub: DevHubAccess | null, texts: string[]): Promise<SecretValues> {
  const names = placeholderNames(texts);

  if (names.length === 0) {
    return { ok: true, values: new Map() };
  }

  if (!devHub) {
    return { ok: false, message: SECRETS_NEED_DEVHUB, denied: false };
  }

  return valuesOf(devHub, names);
}

async function valuesOf(devHub: DevHubAccess, names: string[]): Promise<SecretValues> {
  const answers = await Promise.all(names.map((name) => devHub.client.secretValue(name)));
  const failed = answers.find((answer) => !answer.ok);

  if (failed && !failed.ok) {
    return failed;
  }

  return { ok: true, values: new Map(names.map((name, index) => [name, answers[index].ok ? answers[index].value.value : ""])) };
}
