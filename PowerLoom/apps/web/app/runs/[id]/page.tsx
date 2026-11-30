import { notFound, redirect } from "next/navigation";
import { runPagePath } from "@/lib/runPagePath";

// A run link made the way Flow makes them (`/runs/<id>`) lands on the run's page under Agents; that page tells a run of another vault which
// vault it belongs to, so this route needs no vault check of its own.
export default async function RunLinkPage({ params }: { params: Promise<{ id: string }> }) {
  const path = runPagePath((await params).id);

  if (path === null) {
    notFound();
  }

  redirect(path);
}
