import { validateForm, type AnswerForm, type AnswerFormInput, type Outcome } from "@powerloom/core";

// The form an agent's create tool was given, checked the way PowerLoom's API checks it when the item is answered: no form is
// fine (the answer stays free text), a malformed one comes back as the text the tool tells the agent to fix.
export function checkedForm(input: AnswerFormInput | null | undefined): Outcome<AnswerForm | null> {
  if (!input) {
    return { ok: true, value: null };
  }

  return validateForm(input);
}
