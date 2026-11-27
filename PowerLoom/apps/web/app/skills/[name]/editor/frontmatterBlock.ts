import type { BlockContext, Line, MarkdownConfig } from "@lezer/markdown";

// Markdown reads a frontmatter's closing --- as a heading underline (the fields above become a title that folds), so
// the frontmatter is parsed as a block of its own.
export const frontmatterBlock: MarkdownConfig = {
  defineNodes: [{ name: "Frontmatter", block: true }],
  parseBlock: [
    {
      name: "Frontmatter",
      before: "HorizontalRule",
      parse(context: BlockContext, line: Line): boolean {
        if (context.lineStart !== 0 || line.text !== "---") {
          return false;
        }

        passClosingLine(context, line);
        context.addElement(context.elt("Frontmatter", 0, context.prevLineEnd()));

        return true;
      },
    },
  ],
};

// `line` is the parser's current line: nextLine moves it on.
function passClosingLine(context: BlockContext, line: Line): void {
  let isClosed = false;

  while (!isClosed && context.nextLine()) {
    isClosed = line.text.startsWith("---");
  }

  if (isClosed) {
    context.nextLine();
  }
}
