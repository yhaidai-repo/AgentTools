import type { SENSITIVE_TYPES } from "../sensitiveTypes";

// A kind of data PowerLoom hides in screenshots and GIFs (docs/demonstration-rendering.md).
export type SensitiveType = (typeof SENSITIVE_TYPES)[number];
