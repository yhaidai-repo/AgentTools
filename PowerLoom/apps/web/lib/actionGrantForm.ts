import type { ActionGrantChoice } from "@powerloom/core";

/** The Config form's field names for the grants of user actions. */
export const ACTION_GRANT_FIELDS = {
  /** One per user action shown, with its key. */
  key: "actionKey",
  /** The switch, posting the key while on. */
  switch: "actionGrant",
  /** The declaration the form showed for a key. */
  declaration: (key: string) => `actionDeclaration:${key}`,
};

export function actionGrantChoices(form: FormData): ActionGrantChoice[] {
  const on = new Set(form.getAll(ACTION_GRANT_FIELDS.switch).map(String));

  return form.getAll(ACTION_GRANT_FIELDS.key).map(String).map((key) => ({
    key,
    declaration: String(form.get(ACTION_GRANT_FIELDS.declaration(key)) ?? ""),
    on: on.has(key),
  }));
}
