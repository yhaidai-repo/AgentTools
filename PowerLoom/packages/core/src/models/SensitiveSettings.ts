import type { SensitiveType } from "./SensitiveType";

// A vault's Sensitive data setting (Settings → Data access → Sensitive data): the types it hides on top of the PowerLoom-wide ones (Operations setting alwaysHiddenTypes).
export interface SensitiveSettings {
  additionalTypes: SensitiveType[];
}
