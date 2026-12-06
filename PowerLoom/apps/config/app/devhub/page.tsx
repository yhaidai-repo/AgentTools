import { readDevHubView } from "@powerloom/core";
import { SkeletonPanels } from "@powerloom/ui";
import { Suspense } from "react";
import { DevHubForm } from "@/app/settings/DevHubForm";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { DevHubStatus } from "./DevHubStatus";

export const dynamic = "force-dynamic";

// The vault's DevHub connection; the browser never gets the token, only whether one is saved. The state line asks DevHub
// itself, so it waits behind a skeleton and never holds the form back.
export default async function DevHubPage() {
  const current = await currentVault();

  if (!current) {
    return <NoVault title="DevHub" />;
  }

  const values = await readDevHubView(getDb(), current);

  return (
    <>
      <Suspense fallback={<SkeletonPanels count={1} height={64} />}>
        <DevHubStatus vault={current} values={values} />
      </Suspense>
      <DevHubForm key={`stack-${current}`} values={values} />
    </>
  );
}
