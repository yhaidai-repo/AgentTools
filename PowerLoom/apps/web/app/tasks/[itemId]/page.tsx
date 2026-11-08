import { notFound, redirect } from "next/navigation";
import { WebItemView } from "@/app/items/WebItemView";
import { itemPath } from "@/lib/items";
import { loadItemPage } from "@/lib/pbiDetail";

export const dynamic = "force-dynamic";

// Items without a PBI live here; an item of a PBI opens under its PBI.
export default async function TaskItemPage({ params, searchParams }: { params: Promise<{ itemId: string }>; searchParams: Promise<{ v?: string }> }) {
  const page = await loadItemPage(decodeURIComponent((await params).itemId));

  if (!page) {
    notFound();
  }

  if (page.detail.item.pbiId !== null) {
    redirect(itemPath(page.detail.item));
  }

  return <WebItemView page={page} chosen={(await searchParams).v} />;
}
