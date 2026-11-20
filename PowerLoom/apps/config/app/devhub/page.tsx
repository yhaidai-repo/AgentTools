import { readDevHubSettings } from "@powerloom/core";
import { DevHubForm } from "@/app/settings/DevHubForm";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// The vault's DevHub connection; the browser never gets the token, only whether one is saved.
export default async function DevHubPage() {
  const current = await currentVault();

  if (!current) {
    return <NoVault title="DevHub" />;
  }

  const devHub = await readDevHubSettings(getDb(), current);

  return <DevHubForm key={`stack-${current}`} values={{ enabled: devHub.enabled, url: devHub.url, hasToken: devHub.token.length > 0, buildUnpushedBranches: devHub.buildUnpushedBranches }} />;
}
