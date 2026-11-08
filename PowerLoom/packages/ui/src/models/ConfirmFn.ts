import type { ConfirmOptions } from "./ConfirmOptions";

// An app's confirm window: resolves true when the person goes ahead.
export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;
