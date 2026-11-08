import type { ActionResult } from "./ActionResult";

// An app's server action behind a form: useActionState passes the previous answer and the form's data.
export type FormAction = (previous: ActionResult | null, form: FormData) => Promise<ActionResult>;
