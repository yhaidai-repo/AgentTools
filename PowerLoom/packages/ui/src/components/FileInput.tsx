"use client";

import { useEffect, useRef, useState } from "react";

const ATTACH_TITLE = "Attach files (or paste Ctrl+V / drop them on the form)";

// Several files at once, from the paperclip's picker, the clipboard (Ctrl+V anywhere in the form: a screenshot, or files
// copied in the file explorer) or dropped anywhere on the form (user decisions 2026-10-09 and 2026-11-14). Everything lands
// in one file input, so the form posts the files like any picked ones. `onChosen` runs with the form once files were added
// (a form that attaches them at once submits there); a reset of the form clears the names shown; `restore` puts files back after a reset. `disabled` takes no files (picked, pasted or dropped).
export function FileInput({ name, accept, required, onChosen, disabled = false, restore }: { name: string; accept: string; required?: boolean; onChosen?: (form: HTMLFormElement) => void; disabled?: boolean; restore?: File[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [names, setNames] = useState<string[]>([]);

  function addFiles(files: File[]) {
    const target = input.current;

    if (!target || disabled || files.length === 0) {
      return;
    }

    const transfer = new DataTransfer();

    for (const file of [...(target.files ?? []), ...files.map(withUniqueName)]) {
      transfer.items.add(file);
    }

    target.files = transfer.files;
    setNames(fileNames(target));
    notifyChosen(target);
  }

  function notifyChosen(target: HTMLInputElement) {
    if (target.form) {
      onChosen?.(target.form);
    }
  }

  function clear() {
    if (input.current) {
      input.current.value = "";
    }

    setNames([]);
  }

  function putBack(files: File[]) {
    const target = input.current;

    if (!target) {
      return;
    }

    const transfer = new DataTransfer();

    for (const file of files) {
      transfer.items.add(file);
    }

    target.files = transfer.files;
    setNames(fileNames(target));
  }

  useEffect(() => {
    if (restore) {
      putBack(restore);
    }
  }, [restore]);

  const takeFilesRef = useRef(addFiles);

  takeFilesRef.current = addFiles;

  useEffect(() => {
    const form = input.current?.form;

    if (!form) {
      return;
    }

    const forgetNames = () => setNames([]);
    const stopTaking = takeFilesOn(form, (files) => takeFilesRef.current(files));

    form.addEventListener("reset", forgetNames);

    return () => {
      stopTaking();
      form.removeEventListener("reset", forgetNames);
    };
  }, []);

  return (
    <span className="file-input">
      <input ref={input} type="file" name={name} accept={accept} required={required} multiple className="file-native" tabIndex={-1} onChange={(event) => {
        setNames(fileNames(event.currentTarget));
        notifyChosen(event.currentTarget);
      }} />
      <button type="button" className="secondary attach-button" title={ATTACH_TITLE} aria-label={ATTACH_TITLE} disabled={disabled} onClick={() => input.current?.click()} />
      {names.length > 0 && (
        <span className="file-names">
          {names.join(", ")} <button type="button" className="link-button" onClick={clear}>clear</button>
        </span>
      )}
    </span>
  );
}

// Only a paste or a drop that carries files is taken; text pasted or dropped into a field works as usual.
function takeFilesOn(form: HTMLFormElement, addFiles: (files: File[]) => void): () => void {
  const onPaste = (event: ClipboardEvent) => takeFiles(event, [...(event.clipboardData?.files ?? [])], addFiles);
  const onDrop = (event: DragEvent) => takeFiles(event, [...(event.dataTransfer?.files ?? [])], addFiles);

  form.addEventListener("paste", onPaste);
  form.addEventListener("dragover", allowFileDrop);
  form.addEventListener("drop", onDrop);

  return () => {
    form.removeEventListener("paste", onPaste);
    form.removeEventListener("dragover", allowFileDrop);
    form.removeEventListener("drop", onDrop);
  };
}

function takeFiles(event: Event, files: File[], addFiles: (files: File[]) => void) {
  if (files.length === 0) {
    return;
  }

  event.preventDefault();
  addFiles(files);
}

// Without this the browser refuses the drop, or opens the dropped file in place of the page.
function allowFileDrop(event: DragEvent) {
  if (event.dataTransfer?.types.includes("Files")) {
    event.preventDefault();
  }
}

function fileNames(input: HTMLInputElement): string[] {
  return [...(input.files ?? [])].map((file) => file.name);
}

// A pasted screenshot is always "image.png"; a time stamp keeps several pastes apart.
function withUniqueName(file: File): File {
  if (file.name !== "image.png") {
    return file;
  }

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

  return new File([file], `pasted-${stamp}-${Math.random().toString(36).slice(2, 6)}.png`, { type: file.type });
}
