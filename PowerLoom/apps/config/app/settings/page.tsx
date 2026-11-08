import { redirect } from "next/navigation";
import { legacySettingsTarget } from "@/lib/legacySettings";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// The old settings page, one tab per area (?tab=): Management's links and bookmarks still point here, so each tab goes to
// its page.
export default async function SettingsRedirect({ searchParams }: { searchParams: SearchParams }) {
  redirect(legacySettingsTarget(await searchParams));
}
