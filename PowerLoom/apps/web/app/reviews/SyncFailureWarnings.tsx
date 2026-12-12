import { LocalText } from "@powerloom/ui";
import type { Attention } from "@/lib/systemStatus";

export function SyncFailureWarnings({ warnings }: { warnings: Attention[] }) {
  return warnings.map((warning) => <p key={warning.message} className="text-warn"><LocalText text={warning.message} /></p>);
}
