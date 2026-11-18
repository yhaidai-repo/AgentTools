// What one attach may carry: the apps' server actions take a body of 21 MB (serverActions.bodySizeLimit), which the form's own
// fields share, so the files get a little less.
export const ATTACH_LIMIT_BYTES = 20 * 1024 * 1024;

const MEGABYTE = 1024 * 1024;

/** Why these files cannot be attached at once, in words for the person; null when they fit. */
export function attachProblemOf(files: readonly { size: number }[]): string | null {
  const total = files.reduce((sum, file) => sum + file.size, 0);

  if (total <= ATTACH_LIMIT_BYTES) {
    return null;
  }

  return `These files are ${(total / MEGABYTE).toFixed(1)} MB in all; one attach takes up to ${ATTACH_LIMIT_BYTES / MEGABYTE} MB. Pick fewer or smaller files.`;
}
