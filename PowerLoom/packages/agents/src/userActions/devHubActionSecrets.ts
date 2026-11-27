import type { ActionSecrets } from "@powerloom/core";
import { redactionValues } from "../browser/devHubSecrets";
import type { DevHubAccess } from "../models/DevHubAccess";

export function devHubActionSecrets(devHub: DevHubAccess): ActionSecrets {
  return {
    secretValue: async (name) => {
      const answer = await devHub.client.secretValue(name);

      return answer.ok ? { ok: true, value: answer.value.value } : { ok: false, error: answer.message };
    },
    redactionValues: () => redactionValues(devHub),
  };
}
