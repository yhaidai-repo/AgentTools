import { notInstalledRoute } from "@powerloom/ui/server";
import { currentVault } from "@/lib/currentVault";

export const dynamic = "force-dynamic";

export default notInstalledRoute(currentVault);
