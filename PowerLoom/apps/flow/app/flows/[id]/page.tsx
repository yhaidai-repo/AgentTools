import { redirect } from "next/navigation";

// The page per flow is gone: the workspace shows every flow, and `?flow=` opens the view on this one.
export default async function FlowPage({ params }: { params: Promise<{ id: string }> }) {
  const id = decodeURIComponent((await params).id);

  redirect(`/?flow=${encodeURIComponent(id)}`);
}
