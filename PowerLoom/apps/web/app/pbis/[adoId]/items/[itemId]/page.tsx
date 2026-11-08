import { notFound } from "next/navigation";
import { WebItemView } from "@/app/items/WebItemView";
import { loadItemPage } from "@/lib/pbiDetail";

export const dynamic = "force-dynamic";

export default async function PbiItemPage({ params, searchParams }: { params: Promise<{ adoId: string; itemId: string }>; searchParams: Promise<{ v?: string }> }) {
  const { adoId, itemId } = await params;
  const page = await loadItemPage(decodeURIComponent(itemId));

  if (!page || page.detail.item.pbiId !== Number(adoId)) {
    notFound();
  }

  return <WebItemView page={page} chosen={(await searchParams).v} />;
}
