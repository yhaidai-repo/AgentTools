import type { MouseEvent } from "react";
import type { ConfirmFn } from "../models/ConfirmFn";
import type { ConfirmOptions } from "../models/ConfirmOptions";
import { confirmDialog } from "./confirmDialog";

// A submit button that asks first: the click is held, and the form is submitted with that button once confirmed (its
// own action still decides what runs).
export function confirmedClick(event: MouseEvent<HTMLButtonElement>, options: ConfirmOptions, confirm: ConfirmFn = confirmDialog): void {
  const button = event.currentTarget;
  const form = button.form;

  event.preventDefault();

  if (form) {
    void confirm(options).then((accepted) => accepted && form.requestSubmit(button));
  }
}
