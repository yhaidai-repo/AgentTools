/** A text as it may leave in a problem report: redacted and at most `maxChars` long. */
export type TextCleaner = (text: string, maxChars: number) => string;
