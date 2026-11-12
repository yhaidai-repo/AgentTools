// Enter in a text, number or other input of a form submits it with the form's first submit button, which for an answer form is
// an answer or a dismissal the person never chose. The form stops it; a textarea keeps its new line, a button its click.
export function isImplicitSubmit(key: string, target: { tagName: string; type?: string }): boolean {
  const isInput = target.tagName.toUpperCase() === "INPUT";
  const isButton = target.type === "button" || target.type === "submit";

  return key === "Enter" && isInput && !isButton;
}
