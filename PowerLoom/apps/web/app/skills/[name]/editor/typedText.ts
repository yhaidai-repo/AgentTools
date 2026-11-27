import { Annotation, type Extension } from "@codemirror/state";
import { EditorView, type ViewUpdate } from "@codemirror/view";

// Marks a change that came from the page, so it isn't reported back as typed.
const fromPage = Annotation.define<boolean>();

export function onTypedText(report: (text: string) => void): Extension {
  return EditorView.updateListener.of((update) => {
    if (isTyped(update)) {
      report(update.state.doc.toString());
    }
  });
}

// Puts the page's text into the editor (a newer version loaded) unless it already shows it; the editor's lines end "\n".
export function replaceText(view: EditorView, text: string): void {
  const next = text.replace(/\r\n?/g, "\n");

  if (view.state.doc.toString() !== next) {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next }, annotations: fromPage.of(true) });
  }
}

function isTyped(update: ViewUpdate): boolean {
  return update.docChanged && !update.transactions.some((transaction) => transaction.annotation(fromPage));
}
