import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { NewItem } from "./NewItem";

export const dynamic = "force-dynamic";

// A PBI created in PowerLoom (user decision 2026-10-06): for a vault without an ADO integration, or for work ADO doesn't
// track. It joins the selected vault's backlog like a synced one. The page is New item (the Item pills choose a PBI, a bug or
// a task), titled and footed as Flow's.
export default async function NewPbiPage() {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New item" />;
  }

  return <NewItem vault={vault} cancelHref="/pbis" listCrumb={{ label: "Backlog", href: "/pbis" }} />;
}
