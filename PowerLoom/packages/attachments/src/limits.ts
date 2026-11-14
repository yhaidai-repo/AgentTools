export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

// Files agents read as text; images and every other type are accepted but stored only, as bytes with no text (a file to inspect in the sandbox, not to read).
export const READABLE_EXTENSIONS = [".pdf", ".docx", ".xlsx", ".csv", ".html", ".htm", ".md", ".markdown", ".txt"];
export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".webp"];
// The `accept` of a file input: empty, so the picker offers every file (any type is stored, up to the size limit).
export const ACCEPT_ANY_FILE = "";
