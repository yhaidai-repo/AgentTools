import { ResultLine } from "@/components/ResultLine";
import type { CleanupPreviewState } from "@/models/CleanupPreviewState";
import { CleanupStoreTargets } from "./CleanupStoreTargets";

// What a cleanup would take now, store by store; nothing is deleted by asking.
export function CleanupPreview({ preview }: { preview: CleanupPreviewState | null }) {
  if (!preview) {
    return null;
  }

  return (
    <div className="cleanup-preview">
      <ResultLine result={preview} />
      {preview.report?.stores.map((store) => <CleanupStoreTargets key={store.store} store={store} />)}
    </div>
  );
}
