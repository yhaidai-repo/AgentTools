/** The only code besides its own that goes into an action's bundle. */
export interface TrustedSdk {
  /** The URL `@powerloom/action-sdk` resolves to. */
  entryUrl: string;
  sourceFolder: string;
  /** The package the SDK exports `z` from. */
  zodFolder: string;
}
