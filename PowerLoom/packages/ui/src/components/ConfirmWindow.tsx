"use client";

import { useEffect, useRef, useState } from "react";
import { initialChosen, isComplete } from "../lib/choices";
import type { Chosen } from "../models/Chosen";
import type { DialogRequest } from "../models/DialogRequest";
import { ChoiceFieldset } from "./ChoiceFieldset";

// One window of the confirm host: a question or a notice, with the choices the question asks (the confirm button stays off until each
// has its minimum). When it closes, the focus goes back to what had it when it opened (the button that asked).
export function ConfirmWindow({ request, onAnswer }: { request: DialogRequest; onAnswer: (accepted: boolean, chosen?: Chosen) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { options, isNotice } = request;
  const groups = options.groups ?? [];
  const [chosen, setChosen] = useState<Chosen>(() => initialChosen(groups));

  // Read while the window is first drawn, before it takes the focus (React's development double run of effects would read the window's own).
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement));

  useEffect(() => {
    dialog.current?.showModal();

    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus();
      }
    };
  }, [opener]);

  return (
    <dialog ref={dialog} className="modal confirm-dialog" aria-labelledby="confirm-title" onCancel={(event) => { event.preventDefault(); onAnswer(false); }}>
      <h2 id="confirm-title">{options.title ?? (isNotice ? "PowerLoom" : "Are you sure?")}</h2>
      <p>{options.message}</p>
      {groups.map((group) => <ChoiceFieldset key={group.name} group={group} chosen={chosen[group.name] ?? []} onChange={(values) => setChosen({ ...chosen, [group.name]: values })} />)}
      <div className="actions">
        {!isNotice && <button type="button" className="secondary" autoFocus={options.isDanger} onClick={() => onAnswer(false)}>{options.cancelLabel ?? "Cancel"}</button>}
        <button type="button" className={options.isDanger ? "danger" : undefined} autoFocus={!options.isDanger} disabled={!isComplete(groups, chosen)} onClick={() => onAnswer(true, groups.length > 0 ? chosen : undefined)}>{options.confirmLabel ?? "Confirm"}</button>
      </div>
    </dialog>
  );
}
