import type { ChangeEvent } from "react";
import type { TaskText } from "../models/TaskText";
import type { TaskTextControl } from "../models/TaskTextControl";

// A task text field's input props: the caller's value when it holds the text, else the field keeps its own from `initial`.
export function textFieldProps(field: keyof TaskText, initial: string, control?: TaskTextControl) {
  if (!control) {
    return { defaultValue: initial };
  }

  return {
    value: control.value[field],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => control.onChange({ ...control.value, [field]: event.target.value }),
  };
}
