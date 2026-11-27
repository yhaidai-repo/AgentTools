import type { TrustedSdk } from "./TrustedSdk";

export interface Toolchain {
  sdk: TrustedSdk;
  /** Changes with everything a bundle depends on besides the action's own files. */
  key: string;
}
