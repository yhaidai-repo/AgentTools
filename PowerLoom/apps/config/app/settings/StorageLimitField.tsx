import { Suspense, use, useState } from "react";
import { isOverStorageLimit, storageLimitChoices, storageNowText } from "@powerloom/ui";
import type { StorageUsage } from "@/lib/cleanupUsage";

interface StorageLimitFieldProps {
  usage: Promise<StorageUsage | null>;
  savedMb: number;
}

// The storage past which a cleanup starts without waiting for the daily cleanup, beside what the stores hold now.
export function StorageLimitField({ usage, savedMb }: StorageLimitFieldProps) {
  const [limitMb, setLimitMb] = useState(savedMb);

  return (
    <div className="cleanup-limit">
      <label className="field">
        <span>Storage limit<small>passing it starts a cleanup</small></span>
        <select name="storageLimitMb" value={limitMb} onChange={(event) => setLimitMb(Number(event.target.value))}>
          {storageLimitChoices([savedMb, limitMb]).map((choice) => (
            <option key={choice.value} value={choice.value}>{choice.label}</option>
          ))}
        </select>
      </label>
      <Suspense fallback={<p className="cleanup-limit-now">Measuring…</p>}>
        <StorageNow usage={usage} limitMb={limitMb} />
      </Suspense>
    </div>
  );
}

function StorageNow({ usage, limitMb }: { usage: Promise<StorageUsage | null>; limitMb: number }) {
  const measured = use(usage);

  if (!measured) {
    return <p className="cleanup-limit-now">Current size unknown</p>;
  }

  const bytes = measured.bytes ?? 0;

  return (
    <>
      <p className="cleanup-limit-now">{storageNowText(bytes, limitMb)}</p>
      {isOverStorageLimit(bytes, limitMb) && <p className="cleanup-limit-warning" role="status">Still above the limit after cleanup? Shorten the keep periods or switch to Delete.</p>}
    </>
  );
}
