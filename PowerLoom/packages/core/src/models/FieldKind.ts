// The kinds of control an answer form can have (the same words as PowerLoom's FieldKind).
export const FIELD_KINDS = ["select", "multiselect", "switch", "checkbox", "buttons", "text", "number"] as const;

export type FieldKind = (typeof FIELD_KINDS)[number];
