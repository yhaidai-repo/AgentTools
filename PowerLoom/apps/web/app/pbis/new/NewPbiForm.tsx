"use client";

import { NewPbiForm as SharedNewPbiForm } from "@powerloom/ui";
import { createPbiServerAction } from "../actions";

// Management's New PBI: the shared form with the type, the priority and the repositories (the Flow app's New item shares it).
export function NewPbiForm({ vault, repos, accept }: { vault: string; repos: string[]; accept: string }) {
  return <SharedNewPbiForm action={createPbiServerAction} accept={accept} cancelHref="/pbis" repos={repos} note={<>Creates a PowerLoom PBI in <b>{vault}</b> · no Azure DevOps item</>} />;
}
