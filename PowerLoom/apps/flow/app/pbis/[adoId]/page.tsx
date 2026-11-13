import { notFound } from "next/navigation";
import { NoVault } from "@/components/NoVault";
import { PbiPageView } from "@/components/PbiPageView";
import { currentVault } from "@/lib/currentVault";
import { loadPbiPage } from "@/lib/pbiPage";

export const dynamic = "force-dynamic";

// One PBI inside Flow (plan AB): PowerLoom's own work item, with its tasks and executions. A PBI of another vault is not
// found: every page shows only the vault picked in the web app. `problem`: what New item could not save with the PBI it created.
export default async function PbiPage({ params, searchParams }: { params: Promise<{ adoId: string }>; searchParams: Promise<{ problem?: string }> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="PBI" />;
  }

  const adoId = Number((await params).adoId);
  const page = Number.isInteger(adoId) ? await loadPbiPage(adoId, vault) : null;

  if (!page) {
    notFound();
  }

  return <div className="ui-views"><PbiPageView page={page} problem={(await searchParams).problem} /></div>;
}
